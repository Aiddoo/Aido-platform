import { completionRate, isAllCompleted } from '@aido/api/vocabulary';
import { CATEGORY_COLORS } from '@src/features/planning/category/constants/todo-category.constants';
import type { DailyCompletionSummary } from '@src/features/planning/todo/domains/daily-completion.model';
import type { CompletionsByDate } from '@src/features/planning/todo/domains/daily-completions.model';
import {
  addDaysToDateKey,
  type DateKey,
  dateKeySchema,
  diffDateKeysInDays,
} from '@src/shared/date/date-key';
import { keyBy, range, sumBy } from 'es-toolkit';

export const DEMO_COLOR = {
  work: CATEGORY_COLORS[9],
  health: CATEGORY_COLORS[7],
  home: CATEGORY_COLORS[0],
  hobby: CATEGORY_COLORS[11],
} as const;

/** 카테고리 하나의 [끝낸 수, 모든 수] */
type DemoCount = readonly [completed: number, total: number];
interface DemoDay {
  work?: DemoCount;
  health?: DemoCount;
  home?: DemoCount;
}

export function createDemoCompletion(date: DateKey, day: DemoDay): DailyCompletionSummary {
  const categoryBreakdown = [
    { categoryId: 1, color: DEMO_COLOR.work, count: day.work },
    { categoryId: 2, color: DEMO_COLOR.health, count: day.health },
    { categoryId: 3, color: DEMO_COLOR.home, count: day.home },
  ].flatMap(({ categoryId, color, count }) =>
    count == null ? [] : [{ categoryId, color, completedTodos: count[0], totalTodos: count[1] }],
  );
  const totalTodos = sumBy(categoryBreakdown, (category) => category.totalTodos);
  const completedTodos = sumBy(categoryBreakdown, (category) => category.completedTodos);

  return {
    date,
    totalTodos,
    completedTodos,
    isComplete: isAllCompleted(completedTodos, totalTodos),
    completionRate: completionRate(completedTodos, totalTodos),
    categoryBreakdown,
  };
}

/** 언제 열어도 열두 달이 모두 지난날이라 표시가 다 보인다 */
export const DEMO_YEAR_KEY = dateKeySchema.parse('2025-01-01');
const DEMO_NEXT_YEAR_KEY = dateKeySchema.parse('2026-01-01');
/** 13일마다 되풀이하는 하루들. 요일과 어긋나 달마다 모양이 다르고, 빈 날은 할 일이 없던 날이다 */
const DEMO_YEAR_DAYS = [
  { work: [3, 3] },
  { work: [2, 2], health: [1, 1] },
  { health: [2, 2] },
  { work: [1, 2] },
  {},
  { home: [2, 2] },
  { work: [2, 2] },
  { health: [1, 1] },
  { home: [1, 3] },
  { home: [2, 2], work: [1, 1] },
  { work: [4, 4] },
  {},
  { health: [2, 2], home: [1, 1] },
] as const satisfies readonly DemoDay[];

/** 하루도 빠짐없이 만들어 앱을 켤 때가 아니라 장면을 그릴 때 부른다 */
export function createDemoYearCompletions(): CompletionsByDate {
  const completions = range(diffDateKeysInDays(DEMO_YEAR_KEY, DEMO_NEXT_YEAR_KEY)).flatMap(
    (dayIndex) => {
      const day = DEMO_YEAR_DAYS[dayIndex % DEMO_YEAR_DAYS.length];
      if (day == null || Object.keys(day).length === 0) {
        return [];
      }
      return [createDemoCompletion(addDaysToDateKey(DEMO_YEAR_KEY, dayIndex), day)];
    },
  );

  return keyBy(completions, (completion) => completion.date);
}

/** 일요일에 시작해 딱 네 줄로 끝나는 달이라 무대 안에 다 보인다 */
export const DEMO_MONTH_KEY = dateKeySchema.parse('2026-02-01');
/** 잘릴 수 있는 아랫줄을 피해 둘째 줄의 날을 감는다 */
export const DEMO_WINDING_DATE_KEY = dateKeySchema.parse('2026-02-11');
/** 그 달 1일부터 감는 날 전날까지 */
const DEMO_PAST_COMPLETIONS = (
  [
    { home: [2, 2] },
    { work: [3, 3], health: [1, 1] },
    { work: [2, 3] },
    { work: [2, 2], home: [2, 2] },
    { work: [1, 2], health: [1, 1] },
    { work: [2, 2], health: [1, 1], home: [1, 1] },
    { health: [2, 2] },
    { home: [1, 3] },
    { work: [3, 3] },
    { work: [2, 2], health: [2, 2] },
  ] as const satisfies readonly DemoDay[]
).map((day, dayIndex) => createDemoCompletion(addDaysToDateKey(DEMO_MONTH_KEY, dayIndex), day));

function createDemoMonthCompletions(windingDay: DemoDay): CompletionsByDate {
  return keyBy(
    [...DEMO_PAST_COMPLETIONS, createDemoCompletion(DEMO_WINDING_DATE_KEY, windingDay)],
    (completion) => completion.date,
  );
}

// 배열과 표가 바뀌면 달력이 그림을 새로 만들어, 두 장면의 값을 한 번만 만들어 둔다
export const DEMO_MONTH_COMPLETIONS = {
  unfinished: createDemoMonthCompletions({ work: [1, 2], health: [0, 1], home: [0, 1] }),
  finished: createDemoMonthCompletions({ work: [2, 2], health: [1, 1], home: [1, 1] }),
} as const;
