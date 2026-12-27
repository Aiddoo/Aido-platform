import { toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';
import { defineFixture } from '@src/testing/fixture';

import type { WidgetSummaryInput } from '../apis/widget-snapshot.mapper';
import {
  type WidgetDay,
  type WidgetDaysSnapshot,
  widgetDaySchema,
} from '../schemas/widget-day-payload.schema';
import type { WidgetSnapshotContext } from '../services/widget-sync.service';

/** t를 key(params) 형태로 에코해 굽기 로직을 검증할 수 있게 한다 */
export const echoTranslate: WidgetSnapshotContext['t'] = (key, params) =>
  params ? `${key}(${JSON.stringify(params)})` : key;

export function createWidgetSnapshotContext(
  overrides: Partial<WidgetSnapshotContext> = {},
): WidgetSnapshotContext {
  return {
    t: echoTranslate,
    locale: 'ko',
    now: toInstant('2026-07-12T09:00:00.000Z'),
    timezone: 'Asia/Seoul',
    timeFormat: 'TWELVE_HOUR',
    ...overrides,
  };
}

export function createWidgetSummary(
  overrides: Partial<WidgetSummaryInput> = {},
): WidgetSummaryInput {
  return {
    date: createDateKey('2026-07-12'),
    totalTodos: 5,
    completedTodos: 3,
    isComplete: false,
    currentStreak: 12,
    topTodos: [
      {
        id: 1,
        title: '운동하기',
        completed: true,
        categoryColor: '#B3E5C1',
        scheduledLocalTime: null,
      },
      {
        id: 2,
        title: '회의 자료 준비',
        completed: false,
        categoryColor: '#FFB3B3',
        scheduledLocalTime: '15:00',
      },
    ],
    ...overrides,
  };
}

export const createWidgetDay = defineFixture(widgetDaySchema, {
  state: 'data',
  date: '2026-07-12',
  totalTodos: 5,
  completedTodos: 3,
  currentStreak: 12,
  topTodos: [
    {
      id: 1,
      title: '운동하기',
      completed: true,
      categoryColor: '#B3E5C1',
      scheduledLocalTime: null,
    },
  ],
  completions: [],
  yearCompleteDates: [],
  locale: 'ko',
  timeFormat: 'TWELVE_HOUR',
  strings: {
    addTodo: '할 일 만들기',
    remaining: '{count}개 남았어요',
    remainingShort: '남음',
    streak: '12일 연속',
    allDone: { title: '다 했어요', cta: '내일 또 만나요', short: '완료' },
    empty: { title: '비어 있어요', cta: '할 일 만들기', short: '만들기' },
    loggedOut: { title: '반가워요', cta: '로그인하기', short: '로그인' },
    stale: { title: '새 하루예요', cta: '오늘 할 일 보기', short: '열기' },
    calendar: {
      allDone: '오늘은 다 했어요',
      empty: '오늘은 비었어요',
      completeDays: '이번 달에 다 한 날 {count}일',
    },
    year: { count: '127일', caption: '올해 다 한 날' },
  },
});

/** 인자 하나가 day 하나다. 생략하면 2026-07-12 하루짜리 스냅숏을 만든다 */
export function createWidgetSnapshot(
  todayOverrides: Partial<WidgetDay> = {},
  tomorrowOverrides?: Partial<WidgetDay>,
): WidgetDaysSnapshot {
  const today = createWidgetDay(todayOverrides);
  if (tomorrowOverrides == null) {
    return { days: [today] };
  }
  return {
    days: [today, createWidgetDay({ date: createDateKey('2026-07-13'), ...tomorrowOverrides })],
  };
}
