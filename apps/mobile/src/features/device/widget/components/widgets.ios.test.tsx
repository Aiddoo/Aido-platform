import { runInNewContext } from 'node:vm';

import * as widgetComponents from '@expo/ui/swift-ui';
import * as widgetModifiers from '@expo/ui/swift-ui/modifiers';
import { createDateKey } from '@src/testing/date-key';
import { range } from 'es-toolkit';
import { createWidget } from 'expo-widgets';
import { Children, createElement, isValidElement, type ReactNode } from 'react';

import { createWidgetDay } from '../__tests__/widget-snapshot.fixtures';
import { toTodayWidgetProps } from '../apis/today-widget-props.mapper';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import type { YearWidgetProps } from '../schemas/widget-props-payload.schema';
import { getCalendarWidgetProps } from '../utils/calendar-widget.view-model';
import { getYearWidgetView } from '../utils/year-widget.view-model';

require('./widgets.ios');
const registrations = jest.mocked(createWidget).mock.calls;

const FAMILIES = ['systemSmall', 'systemMedium', 'systemLarge'] as const;
const WIDGET_NAMES = ['AidoTodayList', 'AidoCalendar', 'AidoYear'] as const;
const OPEN_APP_URL = 'aido-dev://feed?date=today';
const ADD_TODO_URL = 'aido-dev://feed?date=today&action=add-todo';

interface WidgetNode {
  type: string;
  props: {
    children?: ReactNode;
    destination?: string;
    modifiers?: { $type?: string; url?: string; label?: string }[];
    systemName?: string;
    uiImage?: string;
  };
}

function collect(node: ReactNode, result: WidgetNode[] = []): WidgetNode[] {
  Children.forEach(node, (child) => {
    if (!isValidElement<WidgetNode['props']>(child)) {
      return;
    }
    result.push({ type: String(child.type), props: child.props });
    collect(child.props.children, result);
  });
  return result;
}

/** 홈 화면처럼 앱 코드가 없는 곳에서 등록한 함수를 돌린다 */
function renderIsolated(name: (typeof WIDGET_NAMES)[number], props: object, environment: object) {
  const layout = registrations.find(([registeredName]) => registeredName === name)?.[1];
  const jsx = (type: string, elementProps: object) => createElement(type, elementProps);
  const render: unknown = runInNewContext(`(${String(layout)})`, {
    ...widgetComponents,
    ...widgetModifiers,
    _jsx: jsx,
    _jsxs: jsx,
    _Fragment: 'Fragment',
  });
  if (typeof render !== 'function') {
    throw new Error('위젯을 실행할 수 없습니다');
  }
  const nodes = collect(render(props, { colorScheme: 'dark', ...environment }));

  return {
    texts: nodes.flatMap(({ type, props: { children } }) =>
      type === 'Text' && typeof children === 'string' ? [children] : [],
    ),
    symbols: nodes.flatMap(({ props: { systemName } }) => systemName ?? []),
    images: nodes.flatMap(({ props: { uiImage } }) => uiImage ?? []),
    destinations: nodes.flatMap(({ type, props: { destination } }) =>
      type === 'Link' && destination ? [destination] : [],
    ),
    widgetUrls: nodes.flatMap(({ props: { modifiers = [] } }) =>
      modifiers.flatMap((modifier) => modifier?.url ?? []),
    ),
    labels: nodes.flatMap(({ props: { modifiers = [] } }) =>
      modifiers.flatMap((modifier) => modifier?.label ?? []),
    ),
  };
}

/** 여섯을 남기고 둘을 끝낸 오늘 */
function createDay(overrides: Partial<WidgetDay> = {}) {
  return createWidgetDay({
    totalTodos: 8,
    completedTodos: 2,
    topTodos: range(8).map((index) => ({
      id: index + 1,
      title: `QA 할 일 ${index + 1}`,
      completed: index >= 6,
      categoryColor: '#FF6B43',
      scheduledLocalTime: null,
    })),
    ...overrides,
  });
}

/** 점 그림의 주소는 앱의 서비스가 넣는다 */
function createYearProps(day: WidgetDay): YearWidgetProps {
  const view = getYearWidgetView(day, day.state, 'aido-dev');
  if (view == null) {
    throw new Error('한 해 기록이 있는 날이어야 한다');
  }
  return {
    ...view,
    months: view.months.map(({ layers, ...month }) => ({
      ...month,
      dots: layers.map(({ tone }) => ({ tone, uri: `file://${month.label}-${tone}.png` })),
    })),
  };
}

describe('iOS 오늘 위젯', () => {
  it.each([
    ['systemSmall', 1, []],
    ['systemMedium', 3, [ADD_TODO_URL, ...range(1, 4).map((id) => `aido-dev://todo/${id}`)]],
    ['systemLarge', 5, [ADD_TODO_URL, ...range(1, 6).map((id) => `aido-dev://todo/${id}`)]],
  ] as const)(
    '%s는 할 일을 %i개 보이고 바탕은 오늘 할 일을 연다',
    (widgetFamily, visibleRows, destinations) => {
      // Given
      const props = toTodayWidgetProps(createDay(), 'data', 'aido-dev');

      // When
      const widget = renderIsolated('AidoTodayList', props, { widgetFamily });

      // Then
      expect(widget.texts.filter((text) => text.startsWith('QA 할 일 '))).toHaveLength(visibleRows);
      expect(widget.widgetUrls).toEqual([OPEN_APP_URL]);
      expect(widget.destinations).toEqual(destinations);
      expect(widget.labels).toContain('6개 남았어요');
    },
  );

  it.each([...FAMILIES, 'accessoryRectangular'])(
    '%s는 다 한 날·빈 날·새 날·로그아웃을 서로 다르게 적는다',
    (widgetFamily) => {
      // Given
      const allDone = createDay({ completedTodos: 8 });

      // When
      const titles = [
        toTodayWidgetProps(allDone, 'data', 'aido-dev'),
        toTodayWidgetProps(createDay(), 'empty', 'aido-dev'),
        toTodayWidgetProps(createDay(), 'stale', 'aido-dev'),
        toTodayWidgetProps(createDay(), 'loggedOut', 'aido-dev'),
      ].map((props) => renderIsolated('AidoTodayList', props, { widgetFamily }).texts[0]);

      // Then
      expect(titles).toEqual(['다 했어요', '비어 있어요', '새 하루예요', '반가워요']);
    },
  );

  it('색을 입힌 화면에서도 끝낸 할 일에만 체크를 그린다', () => {
    // Given
    const day = createDay({
      totalTodos: 2,
      completedTodos: 1,
      topTodos: createDay().topTodos.slice(5, 7),
    });

    // When
    const { symbols } = renderIsolated(
      'AidoTodayList',
      toTodayWidgetProps(day, 'data', 'aido-dev'),
      { widgetFamily: 'systemLarge', widgetRenderingMode: 'accented' },
    );

    // Then
    expect(symbols.filter((symbol) => symbol !== 'plus')).toEqual([
      'seal',
      'seal.fill',
      'checkmark',
    ]);
  });

  it('잠금 화면에는 남은 수와 다음 할 일만 적는다', () => {
    // Given
    const props = toTodayWidgetProps(createDay(), 'data', 'aido-dev');

    // When
    const [circular, rectangular, inline] = [
      'accessoryCircular',
      'accessoryRectangular',
      'accessoryInline',
    ].map((widgetFamily) => renderIsolated('AidoTodayList', props, { widgetFamily }).texts);

    // Then
    expect(circular).toEqual(['6', '남음']);
    expect(rectangular).toEqual(['QA 할 일 1']);
    expect(inline).toEqual(['QA 할 일 1']);
  });
});

describe('iOS 달력 위젯', () => {
  const augustEnd = createDay({
    date: createDateKey('2026-08-31'),
    completions: [{ date: createDateKey('2026-08-01'), status: 'complete' }],
  });

  it.each(FAMILIES)('%s는 여섯 줄인 달의 날을 모두 그리고 누르면 앱이 열린다', (widgetFamily) => {
    // Given
    const props = getCalendarWidgetProps(augustEnd, 'data', 'aido-dev');

    // When
    const { texts, widgetUrls } = renderIsolated('AidoCalendar', props, { widgetFamily });

    // Then
    expect(texts).toEqual(expect.arrayContaining(range(1, 32).map(String)));
    expect(widgetUrls).toEqual([OPEN_APP_URL]);
  });

  it('잠금 화면에는 옆 달의 날까지 이번 주를 적는다', () => {
    // Given
    const props = getCalendarWidgetProps(augustEnd, 'data', 'aido-dev');

    // When
    const { texts } = renderIsolated('AidoCalendar', props, {
      widgetFamily: 'accessoryRectangular',
    });

    // Then
    expect(texts).toEqual(expect.arrayContaining(['30', '31', '1', '2', '3', '4', '5']));
  });
});

describe('iOS 올해 위젯', () => {
  it.each([
    ['systemSmall', []],
    ['systemMedium', range(2, 8).map((month) => `${month}월`)],
    ['systemLarge', range(1, 13).map((month) => `${month}월`)],
  ] as const)('%s가 보이는 달은 %j이다', (widgetFamily, monthLabels) => {
    // Given
    const props = createYearProps(createDay());

    // When
    const { texts, images } = renderIsolated('AidoYear', props, { widgetFamily });

    // Then
    expect(texts).toEqual(expect.arrayContaining(['127일', '올해 다 한 날']));
    expect(texts.filter((text) => text.endsWith('월'))).toEqual(monthLabels);
    expect(images.includes('file://7월-today.png')).toBe(monthLabels.length > 0);
  });
});

describe('iOS 위젯의 첫 화면', () => {
  it.each(WIDGET_NAMES.flatMap((name) => FAMILIES.map((family) => [name, family] as const)))(
    '%s %s는 앱을 한 번 열기 전이나 1.19.0이 남긴 값에서 앱 열기를 안내한다',
    (name, widgetFamily) => {
      // Given
      const legacyProps = { state: 'data', totalTodos: 5, topTodos: [], openAppUrl: OPEN_APP_URL };

      // When
      const [unsynced, legacy] = [{}, legacyProps].map(
        (props) => renderIsolated(name, props, { widgetFamily }).texts,
      );

      // Then
      expect(unsynced).toEqual(['Hello', 'Open Aido']);
      expect(legacy).toEqual(['Hello', 'Open Aido']);
    },
  );
});
