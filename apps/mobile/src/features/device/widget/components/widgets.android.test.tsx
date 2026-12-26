import { runInNewContext } from 'node:vm';

import * as widgetComponents from '@expo/ui/jetpack-compose';
import * as widgetModifiers from '@expo/ui/jetpack-compose/modifiers';
import { range } from 'es-toolkit';
import { createWidget } from 'expo-widgets';
import { Children, createElement, isValidElement, type ReactNode } from 'react';
import { PixelRatio } from 'react-native';

import type {
  AnyWidgetProps,
  CalendarWidgetDay,
  CalendarWidgetProps,
  TodayWidgetProps,
  YearWidgetProps,
} from '../schemas/widget-props-payload.schema';
import { AIDO_WIDGETS } from './widgets.android';

const mockedCreateWidget = jest.mocked(createWidget);
const layoutSource = String(mockedCreateWidget.mock.calls[0]?.[1]);
const [todayWidget] = mockedCreateWidget.mock.results;

const SMALL = { width: 172, height: 188 };
const MEDIUM = { width: 356, height: 188 };
const LARGE = { width: 356, height: 400 };
/** 기기와 홈 화면 격자마다 나올 수 있는 어중간한 크기 */
const ODD_SIZES = [
  { width: 110, height: 50 },
  { width: 110, height: 110 },
  { width: 180, height: 110 },
  { width: 172, height: 420 },
  { width: 250, height: 56 },
  { width: 300, height: 200 },
  { width: 251, height: 250 },
  { width: 400, height: 400 },
  { width: 700, height: 600 },
];
/** 이보다 많은 자식은 Glance가 버린다 */
const MAX_GLANCE_CHILDREN = 10;

const NOW = Date.parse('2026-12-27T00:00:00.000Z');
const HOUR_MS = 3_600_000;
const OPEN_APP_URL = 'aido-dev://feed?date=today';
const ADD_TODO = { url: `${OPEN_APP_URL}&action=add-todo`, label: '할 일 만들기' };

const today: TodayWidgetProps = {
  kind: 'today',
  openAppUrl: OPEN_APP_URL,
  addTodo: ADD_TODO,
  catImageUri: 'file:///cat.webp',
  remaining: { lead: '', count: '6', tail: '개 남았어요', label: '6개 남았어요', short: '남음' },
  completedCount: 2,
  totalCount: 8,
  todos: range(1, 9).map((id) => ({
    title: `할 일 ${id}`,
    completed: id > 6,
    color: '#FF6B43',
    checkColor: '#FFFFFF',
    timeLabel: '오후 3:00',
    destination: `aido-dev://todo/${id}`,
  })),
};

const toDay = (day: number): CalendarWidgetDay => ({
  date: `2026-08-${day}`,
  dayLabel: day < 1 || day > 31 ? '' : String(day),
  tone: day < 1 || day > 31 ? 'outside' : 'complete',
  isToday: day === 31,
  joinsPrevious: true,
  joinsNext: true,
});

/** 여섯 줄인 달 */
const calendar: CalendarWidgetProps = {
  kind: 'calendar',
  openAppUrl: OPEN_APP_URL,
  addTodo: ADD_TODO,
  catImageUri: 'file:///cat.webp',
  monthLabel: '8월',
  longMonthLabel: '8월',
  weekdayLabels: ['일', '월', '화', '수', '목', '금', '토'],
  weeks: range(6).map((week) => range(7).map((index) => toDay(week * 7 + index - 5))),
  thisWeek: range(7).map((index) => toDay(index + 25)),
  completeDays: { count: '31', label: '이번 달에 다 한 날 31일' },
  summary: '6개 남았어요',
  streakLabel: '31일 연속',
  nextTodo: today.todos[0],
  footnote: '내일 또 만나요',
};

const year: YearWidgetProps = {
  kind: 'year',
  openAppUrl: OPEN_APP_URL,
  catImageUri: 'file:///cat.webp',
  countLabel: '128일',
  caption: '올해 다 한 날',
  months: range(1, 13).map((month) => ({
    label: `${month}월`,
    isCurrent: month === 12,
    dots: [
      { tone: 'past', uri: `file:///past-${month}.png` },
      { tone: 'today', uri: `file:///today-${month}.png` },
    ],
  })),
  recentMonthIndex: 6,
};

interface WidgetNode {
  type: string;
  childCount: number;
  props: {
    children?: ReactNode;
    source?: { uri: string };
    contentDescription?: string;
    modifiers?: Record<string, unknown>[];
  };
}

function collect(node: ReactNode, result: WidgetNode[] = []): WidgetNode[] {
  for (const child of Children.toArray(node)) {
    if (isValidElement<WidgetNode['props']>(child)) {
      result.push({
        type: String(child.type),
        childCount: Children.toArray(child.props.children).length,
        props: child.props,
      });
      collect(child.props.children, result);
    }
  }
  return result;
}

/** 홈 화면처럼 앱 코드가 없는 곳에서 등록한 함수를 돌린다 */
function renderIsolated(
  snapshot: { entries?: { startsAt: number; props: AnyWidgetProps }[] },
  widgetSize: { width: number; height: number },
  { now = NOW, locale = 'ko-KR' } = {},
) {
  const jsx = (type: string, props: object, key?: string) => createElement(type, { ...props, key });
  const render: unknown = runInNewContext(`(${layoutSource})`, {
    ...widgetComponents,
    ...widgetModifiers,
    _jsx: jsx,
    _jsxs: jsx,
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ locale }) }) },
  });
  if (typeof render !== 'function') {
    throw new Error('위젯을 실행할 수 없습니다');
  }
  const nodes = collect(render(snapshot, { colorScheme: 'dark', date: new Date(now), widgetSize }));
  const modifiers = nodes.flatMap(({ props }) => props.modifiers ?? []);

  return {
    nodes,
    modifiers,
    texts: nodes.flatMap(({ type, props: { children } }) =>
      type === 'Text' && typeof children === 'string' ? [children.replaceAll('\u2060', '')] : [],
    ),
    images: nodes.flatMap(({ props: { source } }) => source?.uri ?? []),
    labels: nodes.flatMap(({ props: { contentDescription } }) => contentDescription ?? []),
    urls: modifiers.flatMap(({ $type, url }) => ($type === 'openURL' ? [url] : [])),
  };
}

const show = (props: AnyWidgetProps) => ({ entries: [{ startsAt: NOW, props }] });

describe('Android 위젯 격리 렌더링', () => {
  it.each([
    ['작은 크기', SMALL, [1], false],
    ['중간 크기', MEDIUM, [1, 2, 3], true],
    ['큰 크기', LARGE, [1, 2, 3, 4, 5, 6], true],
  ])('오늘 %s는 들어가는 만큼의 할 일을 각자의 상세로 잇는다', (_, size, ids, hasAddTodo) => {
    // When
    const { texts, urls } = renderIsolated(show(today), size);

    // Then
    expect(texts.filter((text) => text.startsWith('할 일 '))).toEqual(
      ids.map((id) => `할 일 ${id}`),
    );
    expect([...urls].sort()).toEqual(
      [
        OPEN_APP_URL,
        ...(hasAddTodo ? [ADD_TODO.url] : []),
        ...ids.map((id) => `aido-dev://todo/${id}`),
      ].sort(),
    );
  });

  it.each([
    ['allDone', { yarnCount: 1, addTodoCount: 0 }],
    ['empty', { yarnCount: 0, addTodoCount: 1 }],
    ['loggedOut', { yarnCount: 0, addTodoCount: 0 }],
    ['stale', { yarnCount: 0, addTodoCount: 0 }],
  ] as const)('%s이면 한마디와 안내만 보인다', (kind, { yarnCount, addTodoCount }) => {
    // Given
    const notice = { kind, title: '한 마디', cta: '안내', short: '' };

    // When
    const { texts, images, labels } = renderIsolated(show({ ...today, notice }), LARGE);

    // Then
    expect(texts).toEqual(['한 마디', '안내']);
    expect(images.filter((image) => image === 'widget_yarn')).toHaveLength(yarnCount);
    expect(labels).toEqual(addTodoCount === 1 ? [ADD_TODO.label] : []);
  });

  it.each([
    ['자정 전', NOW + HOUR_MS, '12월'],
    ['자정이 지난 뒤', NOW + 25 * HOUR_MS, '1월'],
    ['기기 시계를 되돌린 때', NOW - HOUR_MS, '12월'],
  ])('%s에는 그때의 값을 그린다', (_, now, monthLabel) => {
    // Given
    const entries = [
      { startsAt: NOW, props: { ...calendar, monthLabel: '12월' } },
      { startsAt: NOW + 24 * HOUR_MS, props: { ...calendar, monthLabel: '1월' } },
    ];

    // When
    const { texts } = renderIsolated({ entries }, SMALL, { now });

    // Then
    expect(texts[0]).toBe(monthLabel);
  });

  it.each([
    ['ko-KR', ['반가워요', '앱 열기']],
    ['en-US', ['Hello', 'Open Aido']],
  ])('앱을 한 번도 열지 않았으면 %s 기기에 고양이와 인사가 보인다', (locale, greeting) => {
    // When
    const { images, texts } = renderIsolated({}, MEDIUM, { locale });

    // Then
    expect(texts).toEqual(greeting);
    expect(images).toContain('widget_cat');
  });

  it.each([
    ['작은 크기', SMALL],
    ['중간 크기', MEDIUM],
    ['큰 크기', LARGE],
  ])('달력 %s는 여섯 줄인 달의 날을 모두 그린다', (_, size) => {
    // When
    const { texts } = renderIsolated(show(calendar), size);

    // Then
    expect(texts).toEqual(expect.arrayContaining(range(1, 32).map(String)));
  });

  it('지난 값인 작은 달력은 판에 앱을 열라는 말을 적는다', () => {
    // Given
    const stale = { ...calendar, addTodo: undefined, completeDays: undefined, footnote: '앱 열기' };

    // When
    const { texts } = renderIsolated(show(stale), SMALL);

    // Then
    expect(texts.slice(0, 2)).toEqual(['8월', '앱 열기']);
  });

  it('한 줄짜리 달력은 이번 주만 그린다', () => {
    // When
    const { texts } = renderIsolated(show(calendar), { width: 356, height: 70 });

    // Then
    expect(texts.filter((text) => /^\d+$/.test(text))).toEqual(range(25, 32).map(String));
  });

  it('두 자리 날짜 일곱 개가 붙는 좁은 달력은 오늘만 그린다', () => {
    // When
    const { texts } = renderIsolated(show(calendar), { width: 110, height: 110 });

    // Then
    expect(texts).toEqual(['8월', '31']);
  });

  it.each([
    ['작은 크기', SMALL, []],
    ['한 줄짜리 크기', { width: 356, height: 56 }, []],
    ['중간 크기', MEDIUM, range(7, 13)],
    ['큰 크기', LARGE, range(1, 13)],
  ])('올해 %s는 보이는 달만 점 그림을 읽는다', (_, size, months) => {
    // When
    const { images } = renderIsolated(show(year), size);

    // Then
    expect(images.filter((image) => image.includes('past-'))).toEqual(
      months.map((month) => `file:///past-${month}.png`),
    );
  });

  it('그림을 옮기지 못했으면 점 없이 고양이와 글자만 그린다', () => {
    // Given
    const months = year.months.map((month) => ({ ...month, dots: [] }));

    // When
    const { images, texts } = renderIsolated(
      show({ ...year, months, catImageUri: undefined }),
      LARGE,
    );

    // Then
    expect(images.filter((image) => image.startsWith('file:'))).toEqual([]);
    expect(images).toContain('widget_cat');
    expect(texts).toEqual(expect.arrayContaining(['128일', '1월', '12월']));
  });

  it.each([SMALL, MEDIUM, LARGE, ...ODD_SIZES])(
    '$width×$height에서 Glance가 버리는 자식이나 음수 자리가 없다',
    (size) => {
      // Given
      const notice = {
        kind: 'empty',
        title: '비어 있어요',
        cta: '할 일 만들기',
        short: '',
      } as const;
      const cases = [today, { ...today, todos: [] }, { ...today, notice }, calendar, year];

      // When
      const widgets = cases.map((props) => renderIsolated(show(props), size));

      // Then
      const crowded = widgets.flatMap(({ nodes }) =>
        nodes.filter(({ childCount }) => childCount > MAX_GLANCE_CHILDREN),
      );
      const invalidLengths = widgets.flatMap(({ modifiers }) =>
        modifiers.filter((modifier) =>
          Object.values(modifier).some(
            (value) => typeof value === 'number' && !(0 <= value && Number.isFinite(value)),
          ),
        ),
      );
      expect({ crowded, invalidLengths }).toEqual({ crowded: [], invalidLengths: [] });
    },
  );
});

describe('AIDO_WIDGETS', () => {
  it('timeline을 시작 시각과 기기 글자 배율이 든 값 하나로 쓴다', () => {
    // When
    AIDO_WIDGETS.today.updateTimeline([{ date: new Date(NOW), props: today }]);

    // Then
    expect(todayWidget?.value.updateSnapshot).toHaveBeenCalledWith({
      ...show(today),
      fontScale: PixelRatio.getFontScale(),
    });
  });

  it('값이 없는 key는 네이티브로 넘기지 않는다', () => {
    // Given
    const [todo] = today.todos;
    if (todo == null) {
      throw new Error('할 일이 든 위젯 값이 있어야 한다');
    }

    // When
    AIDO_WIDGETS.today.updateTimeline([
      {
        date: new Date(NOW),
        props: { ...today, catImageUri: undefined, todos: [{ ...todo, timeLabel: undefined }] },
      },
    ]);

    // Then
    const { catImageUri: _catImageUri, ...todayWithoutCat } = today;
    const { timeLabel: _timeLabel, ...todoWithoutTime } = todo;
    expect(todayWidget?.value.updateSnapshot.mock.lastCall).toStrictEqual([
      {
        fontScale: PixelRatio.getFontScale(),
        entries: [{ startsAt: NOW, props: { ...todayWithoutCat, todos: [todoWithoutTime] } }],
      },
    ]);
  });
});
