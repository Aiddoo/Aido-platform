import { runInNewContext } from 'node:vm';

import * as widgetComponents from '@expo/ui/swift-ui';
import * as widgetModifiers from '@expo/ui/swift-ui/modifiers';
import { createDateKey } from '@src/testing/date-key';
import { range } from 'es-toolkit';
import { createWidget } from 'expo-widgets';
import { Children, createElement, isValidElement, type ReactNode } from 'react';

import { createWidgetDaySnapshot } from '../__tests__/widget-snapshot.fixtures';
import { toWidgetProps } from '../apis/widget-props.mapper';
import type { StoredWidgetDay } from '../schemas/widget-snapshot-storage.schema';
import { getCalendarWidgetProps } from '../utils/calendar-widget.view-model';

require('./widgets.ios');
const registrations = jest.mocked(createWidget).mock.calls;

const FAMILIES = ['systemSmall', 'systemMedium', 'systemLarge'] as const;
const OPEN_APP_URL = 'aido-dev://feed?date=today';
const ADD_TODO_URL = 'aido-dev://feed?date=today&action=add-todo';

interface WidgetNode {
  type: string;
  props: {
    children?: ReactNode;
    destination?: string;
    modifiers?: { $type?: string; url?: string; label?: string }[];
    systemName?: string;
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
function renderIsolated(name: string, props: object, environment: object) {
  const layout = registrations.find(([registeredName]) => registeredName === name)?.[1];
  const jsx = (type: string, elementProps: object) => createElement(type, elementProps);
  const render: unknown = runInNewContext(`(${String(layout)})`, {
    ...widgetComponents,
    ...widgetModifiers,
    _jsx: jsx,
    _jsxs: jsx,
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
function createDay(overrides: Partial<StoredWidgetDay> = {}) {
  return createWidgetDaySnapshot({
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

describe('iOS 오늘 위젯 격리 렌더링과 앱 이동', () => {
  it.each([
    ['systemSmall', 1, []],
    ['systemMedium', 3, [ADD_TODO_URL, ...range(1, 4).map((id) => `aido-dev://todo/${id}`)]],
    ['systemLarge', 5, [ADD_TODO_URL, ...range(1, 6).map((id) => `aido-dev://todo/${id}`)]],
  ] as const)(
    '%s는 %i개 할 일을 표시하고 루트 이동 URL을 한 번만 지정한다',
    (widgetFamily, visibleRows, destinations) => {
      // Given
      const props = toWidgetProps(createDay(), 'data', 'aido-dev');

      // When
      const widget = renderIsolated('AidoTodayList', props, { widgetFamily });

      // Then
      expect(widget.texts.filter((text) => text.startsWith('QA 할 일 '))).toHaveLength(visibleRows);
      expect(widget.widgetUrls).toEqual([OPEN_APP_URL]);
      expect(widget.destinations).toEqual(destinations);
      expect(widget.labels).toContain(props.remaining?.label);
    },
  );

  it.each(FAMILIES)('%s는 다 한 날·빈 날·새 날·로그아웃을 서로 다르게 적는다', (widgetFamily) => {
    // Given
    const { strings } = createDay();
    const allDone = createDay({ completedTodos: 8 });
    const empty = createDay({ state: 'empty', totalTodos: 0, completedTodos: 0 });

    // When
    const titles = [
      toWidgetProps(allDone, 'data', 'aido-dev'),
      toWidgetProps(empty, 'empty', 'aido-dev'),
      toWidgetProps(createDay(), 'stale', 'aido-dev'),
      toWidgetProps(createDay(), 'loggedOut', 'aido-dev'),
    ].map((props) => renderIsolated('AidoTodayList', props, { widgetFamily }).texts[0]);

    // Then
    expect(titles).toEqual([
      strings.allDoneLabel,
      strings.emptyTitle,
      strings.staleTitle,
      strings.loggedOutTitle,
    ]);
  });

  it('색을 입힌 화면에서도 끝낸 할 일에만 체크를 그린다', () => {
    // Given
    const day = createDay({
      totalTodos: 2,
      completedTodos: 1,
      topTodos: createDay().topTodos.slice(5, 7),
    });

    // When
    const { symbols } = renderIsolated('AidoTodayList', toWidgetProps(day, 'data', 'aido-dev'), {
      widgetFamily: 'systemLarge',
      widgetRenderingMode: 'accented',
    });

    // Then
    expect(symbols.filter((symbol) => symbol !== 'plus')).toEqual([
      'seal',
      'seal.fill',
      'checkmark',
    ]);
  });

  it('업데이트하고 첫 동기화 전에는 1.19.0이 남긴 props로 그린다', () => {
    // Given
    const props = {
      state: 'data',
      maxRows: 4,
      totalTodos: 5,
      completedTodos: 3,
      completionRate: 60,
      isComplete: false,
      currentStreak: 12,
      topTodos: [
        {
          id: 1,
          title: '운동하기',
          completed: true,
          color: '#B3E5C1',
          destination: 'aido-dev://todo/1',
        },
        {
          id: 2,
          title: '회의 자료 준비',
          completed: false,
          color: '#FFB3B3',
          destination: 'aido-dev://todo/2',
        },
      ],
      openAppUrl: OPEN_APP_URL,
      addTodoUrl: ADD_TODO_URL,
      addTodoLabel: '할 일 만들기',
      progressTitle: '오늘의 할 일',
      percentLabel: '60%',
      compactStreakLabel: '12일',
      allDoneLabel: '모두 완료!',
      moreLabelTemplate: '+{count}개 더',
      stateTitle: '오늘은 아직 할 일이 없어요',
      stateCta: '오늘의 첫 할 일 만들기',
    };

    // When
    const { texts } = renderIsolated('AidoTodayList', props, { widgetFamily: 'systemMedium' });

    // Then
    expect(texts).toEqual(['2', '회의 자료 준비']);
  });
});

describe('iOS 달력 위젯 격리 렌더링', () => {
  it.each(FAMILIES)('%s는 여섯 줄인 달의 날을 모두 그리고 누르면 앱이 열린다', (widgetFamily) => {
    // Given
    const day = createDay({
      date: createDateKey('2026-08-31'),
      completions: [{ date: createDateKey('2026-08-01'), status: 'complete' }],
    });
    const props = getCalendarWidgetProps(day, 'data', toWidgetProps(day, 'data', 'aido-dev'));

    // When
    const { texts, widgetUrls } = renderIsolated('AidoCalendar', props, { widgetFamily });

    // Then
    expect(texts).toEqual(expect.arrayContaining(range(1, 32).map(String)));
    expect(widgetUrls).toEqual([OPEN_APP_URL]);
  });

  it.each(FAMILIES)('%s는 첫 동기화 전에 로그인 안내만 보인다', (widgetFamily) => {
    // Given
    const initialProps = registrations.find(([name]) => name === 'AidoCalendar')?.[2] ?? {};

    // When
    const { texts } = renderIsolated('AidoCalendar', initialProps, { widgetFamily });

    // Then
    expect(texts).toEqual(['Hello', 'Sign in']);
  });
});
