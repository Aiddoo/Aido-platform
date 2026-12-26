import { createDateKey } from '@src/testing/date-key';
import { range } from 'es-toolkit';
import { Children, isValidElement, type ReactNode } from 'react';
import type { WidgetInfo } from 'react-native-android-widget';

import { createWidgetDaySnapshot } from '../__tests__/widget-snapshot.fixtures';
import { toInitialCalendarWidgetProps } from '../apis/widget-initial-props.mapper';
import { toWidgetProps } from '../apis/widget-props.mapper';
import type { ANDROID_WIDGET_DEFINITIONS } from '../constants/widget.constants';
import type { WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { StoredWidgetDay } from '../schemas/widget-snapshot-storage.schema';
import { getCalendarWidgetProps } from '../utils/calendar-widget.view-model';
import { getInitialWidgetCopy } from '../utils/widget-initial-copy.view-model';
import { renderAndroidCalendarWidget, renderAndroidWidget } from './widgets.android';

type NodeProps = {
  children?: ReactNode;
  text?: string;
  svg?: string;
  style?: Record<string, unknown>;
  maxLines?: number;
  truncate?: string;
  allowFontScaling?: boolean;
  clickAction?: string;
  clickActionData?: Record<string, unknown>;
};

type WidgetNode = { type: string; props: NodeProps };

type FunctionComponent = (props: NodeProps) => ReactNode;

// Widget 트리는 클래스 컴포넌트를 쓰지 않는다. prototype 표식으로 함수 컴포넌트만 직접 호출한다.
function isFunctionComponent(type: unknown): type is FunctionComponent {
  return typeof type === 'function' && !('isReactComponent' in type.prototype);
}

// The native tree collector invokes local components directly, without a React root.
function collect(node: ReactNode, result: WidgetNode[] = []): WidgetNode[] {
  Children.forEach(node, (child) => {
    if (!isValidElement<NodeProps>(child)) {
      return;
    }
    if (isFunctionComponent(child.type)) {
      collect(child.type(child.props), result);
      return;
    }
    result.push({ type: String(child.type), props: child.props });
    collect(child.props.children, result);
  });
  return result;
}

type WidgetName = (typeof ANDROID_WIDGET_DEFINITIONS)[number]['name'];

const SLOT_SIZES = {
  AidoTodaySummary: { width: 178, height: 210 },
  AidoTodayList: { width: 374, height: 210 },
  AidoTodayLarge: { width: 374, height: 420 },
  AidoCalendar: { width: 178, height: 210 },
  AidoCalendarWide: { width: 374, height: 210 },
} as const satisfies Record<WidgetName, { width: number; height: number }>;

const TODAY_WIDGETS = ['AidoTodaySummary', 'AidoTodayList', 'AidoTodayLarge'] as const;
const CALENDAR_WIDGETS = ['AidoCalendar', 'AidoCalendarWide'] as const;

const OPEN_APP_URL = 'aido-dev://feed?date=today';
const ADD_TODO_URL = 'aido-dev://feed?date=today&action=add-todo';

function createWidgetInfo(widgetName: WidgetName, fontScale = 1): WidgetInfo {
  return {
    widgetName,
    widgetId: 42,
    ...SLOT_SIZES[widgetName],
    screenInfo: {
      screenWidthDp: 412,
      screenHeightDp: 915,
      density: 2.6,
      densityDpi: 420,
      fontScale,
    },
  };
}

/** 여덟 가운데 앞 셋을 끝낸 오늘 */
function createDay(overrides: Partial<StoredWidgetDay> = {}) {
  return createWidgetDaySnapshot({
    totalTodos: 8,
    completedTodos: 3,
    topTodos: range(8).map((index) => ({
      id: index + 1,
      title: `Widget QA ${index + 1}`,
      completed: index < 3,
      categoryColor: '#4CBFA8',
      scheduledLocalTime: null,
    })),
    ...overrides,
  });
}

function renderToday(
  widgetName: (typeof TODAY_WIDGETS)[number],
  {
    day = createDay(),
    status = day.state,
    fontScale,
    userId = 'user-42',
  }: {
    day?: StoredWidgetDay;
    status?: WidgetSnapshotStatus;
    fontScale?: number;
    userId?: string | null;
  } = {},
) {
  const representation = renderAndroidWidget(
    toWidgetProps(day, status, 'aido-dev'),
    createWidgetInfo(widgetName, fontScale),
    userId,
  );
  if (!('light' in representation)) {
    throw new Error('Theme variants missing');
  }
  return collect(representation.light);
}

const WORD_JOINER = '\u2060';

/** 눈에 보이는 글자. 낱말을 묶는 폭 없는 글자는 뺀다 */
function texts(nodes: WidgetNode[]) {
  return nodes
    .filter((node) => node.type === 'TextWidget')
    .map((node) => node.props.text?.replaceAll(WORD_JOINER, ''));
}

function todoTitles(nodes: WidgetNode[]) {
  return texts(nodes).filter((text) => text?.startsWith('Widget QA '));
}

function clickData(nodes: WidgetNode[]) {
  return nodes.flatMap(({ props }) => (props.clickActionData ? [props.clickActionData] : []));
}

/** 크기를 적지 않아도 되는 것은 정사각형뿐이다. androidsvg가 512×512에 그린다 */
function findShrunkDrawings(nodes: WidgetNode[]) {
  return nodes.flatMap(({ props: { svg = '' } }) => {
    const [, width, height] = /viewBox="\S+ \S+ (\S+) (\S+)"/.exec(svg) ?? [];
    const isSized = /<svg [^>]*\bwidth="[^"]+" height="[^"]+"/.test(svg);
    return width === height || isSized ? [] : [svg];
  });
}

describe('renderAndroidWidget', () => {
  it.each(TODAY_WIDGETS)('%s의 정사각형이 아닌 그림에는 크기를 적는다', (widgetName) => {
    // When
    const nodes = renderToday(widgetName);

    // Then
    expect(findShrunkDrawings(nodes)).toEqual([]);
  });

  it.each(TODAY_WIDGETS)('%s의 모든 클릭을 하나의 collection 항목 안에 둔다', (widgetName) => {
    // When
    const nodes = renderToday(widgetName);
    const collections = nodes.filter((node) => node.type === 'ListWidget');
    const collection = collections[0];
    const itemNodes = collect(collection?.props.children);

    // Then
    expect(collections).toHaveLength(1);
    expect(Children.count(collection?.props.children)).toBe(1);
    expect(clickData(itemNodes)).toEqual(clickData(nodes));
  });

  it('큰 위젯은 남은 것부터 다섯 개를 보이고 할 일·작성 클릭에 계정과 목적지를 붙인다', () => {
    // When
    const nodes = renderToday('AidoTodayLarge');

    // Then
    const clicks = nodes.filter((node) => node.props.clickAction);
    expect(clicks.every((node) => node.props.clickAction === 'AIDO_WIDGET_NAVIGATE')).toBe(true);
    expect(clickData(nodes)).toEqual([
      { uri: OPEN_APP_URL, userId: 'user-42' },
      { uri: ADD_TODO_URL, userId: 'user-42' },
      ...[4, 5, 6, 7, 8].map((id) => ({ uri: `aido-dev://todo/${id}`, userId: 'user-42' })),
    ]);
  });

  it.each([
    { fontScale: 1, expected: 3 },
    { fontScale: 1.3, expected: 2 },
  ])(
    '중간 위젯은 글자 배율 $fontScale에서 남은 할 일을 $expected줄 보인다',
    ({ fontScale, expected }) => {
      // When
      const nodes = renderToday('AidoTodayList', { fontScale });

      // Then
      expect(todoTitles(nodes)).toHaveLength(expected);
    },
  );

  it.each(TODAY_WIDGETS)('%s의 빈 상태는 할 일 없이 안내를 보인다', (widgetName) => {
    // Given
    const day = createDay({ state: 'empty', totalTodos: 0, completedTodos: 0 });

    // When
    const nodes = renderToday(widgetName, { day });

    // Then
    expect(texts(nodes)).toEqual([day.strings.emptyTitle, day.strings.emptyCta]);
    expect(clickData(nodes).some(({ uri }) => uri === ADD_TODO_URL)).toBe(
      widgetName !== 'AidoTodaySummary',
    );
  });

  it.each(TODAY_WIDGETS)('%s의 다 한 날은 남은 수 대신 다 했다고 적는다', (widgetName) => {
    // Given
    const { strings } = createDay();
    const day = createDay({
      totalTodos: 3,
      completedTodos: 3,
      strings: { ...strings, allDoneCta: '내일 또 만나요' },
    });

    // When
    const nodes = renderToday(widgetName, { day });

    // Then
    expect(texts(nodes)).toEqual([strings.allDoneLabel, '내일 또 만나요']);
  });

  it.each(['loggedOut', 'stale'] as const)(
    '%s 상태에서는 개인정보 대신 안내문과 앱 열기를 표시한다',
    (status) => {
      // Given
      const { strings } = createDay();
      const notice = {
        loggedOut: [strings.loggedOutTitle, strings.loggedOutCta],
        stale: [strings.staleTitle, strings.staleCta],
      }[status];

      // When
      const nodes = renderToday('AidoTodayLarge', { status, userId: null });

      // Then
      expect(texts(nodes)).toEqual(notice);
      expect(clickData(nodes)).toEqual([{ uri: OPEN_APP_URL, userId: null }]);
    },
  );
});

describe('renderAndroidCalendarWidget', () => {
  function renderCalendar(
    widgetName: (typeof CALENDAR_WIDGETS)[number],
    calendar: Parameters<typeof renderAndroidCalendarWidget>[0],
  ) {
    const representation = renderAndroidCalendarWidget(
      calendar,
      createWidgetInfo(widgetName),
      'user-42',
    );
    if (!('light' in representation)) {
      throw new Error('Theme variants missing');
    }
    return collect(representation.light);
  }

  it.each(CALENDAR_WIDGETS)(
    '%s는 여섯 줄인 달의 날을 모두 그리고 누르면 앱이 열린다',
    (widgetName) => {
      // Given
      const day = createDay({ date: createDateKey('2026-08-31') });
      const calendar = getCalendarWidgetProps(day, 'data', toWidgetProps(day, 'data', 'aido-dev'));

      // When
      const nodes = renderCalendar(widgetName, calendar);

      // Then
      const drawing = nodes.map((node) => node.props.svg ?? '').join('');
      const drawnDays = Array.from(drawing.matchAll(/>(\d+)<\/text>/g), ([, label]) => label);
      expect(drawnDays).toEqual(range(1, 32).map(String));
      expect(findShrunkDrawings(nodes)).toEqual([]);
      expect(clickData(nodes)).toEqual([{ uri: OPEN_APP_URL, userId: 'user-42' }]);
    },
  );

  it.each(CALENDAR_WIDGETS)('%s는 첫 동기화 전에 안내만 보인다', (widgetName) => {
    // Given
    const copy = getInitialWidgetCopy('ko');

    // When
    const nodes = renderCalendar(widgetName, toInitialCalendarWidgetProps(copy));

    // Then
    expect(texts(nodes)).toEqual([copy.stateTitle, copy.stateCta]);
  });
});
