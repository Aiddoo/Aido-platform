import { sortBy } from "es-toolkit";

import type { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { type CategoryCompletion, DailyCompletion } from "./daily-completion.aggregate.js";
import type { DateRange } from "./date-range.vo.js";

/** 같은 기간·완료 여부·카테고리로 묶은 할 일 수. endDate가 없으면 하루짜리다 */
export interface TodoCompletionGroup {
  readonly startDate: Temporal.PlainDate;
  readonly endDate: Temporal.PlainDate | null;
  readonly completed: boolean;
  readonly categoryId: TodoCategoryId;
  readonly categoryColor: string;
  readonly todoCount: number;
}

function countByCategory(groups: readonly TodoCompletionGroup[]): CategoryCompletion[] {
  const categories = new Map<number, CategoryCompletion>();
  for (const { categoryId, categoryColor, completed, todoCount } of groups) {
    const previous = categories.get(categoryId.value);
    categories.set(categoryId.value, {
      categoryId,
      color: previous?.color ?? categoryColor,
      totalTodos: (previous?.totalTodos ?? 0) + todoCount,
      completedTodos: (previous?.completedTodos ?? 0) + (completed ? todoCount : 0),
    });
  }
  return [...categories.values()];
}

function laterOf(left: Temporal.PlainDate, right: Temporal.PlainDate): Temporal.PlainDate {
  return Temporal.PlainDate.compare(left, right) >= 0 ? left : right;
}

function earlierOf(left: Temporal.PlainDate, right: Temporal.PlainDate): Temporal.PlainDate {
  return Temporal.PlainDate.compare(left, right) <= 0 ? left : right;
}

/**
 * 할 일이 그날에 있는 날만 센다: startDate <= 그날 AND (endDate >= 그날 OR (endDate 없음 AND startDate = 그날)).
 * identity 연속 기록·notification 주간 집계와 같은 규칙이고, 끝없이 긴 기간도 조회 구간 안의 날만 펼친다
 */
function daysCounted(group: TodoCompletionGroup, range: DateRange): Temporal.PlainDate[] {
  const first = laterOf(group.startDate, range.start);
  const last = earlierOf(group.endDate ?? group.startDate, range.end);
  const days: Temporal.PlainDate[] = [];
  for (let day = first; Temporal.PlainDate.compare(day, last) <= 0; day = day.add({ days: 1 })) {
    days.push(day);
  }
  return days;
}

/** 조회 구간의 날짜별 완료 현황(날짜 오름차순). 할 일이 없는 날은 넣지 않는다. */
export function tallyDailyCompletions(params: {
  readonly userId: UserId;
  readonly range: DateRange;
  readonly groups: readonly TodoCompletionGroup[];
}): DailyCompletion[] {
  const dayEntries = params.groups.flatMap((group) =>
    daysCounted(group, params.range).map((date) => ({ date: date.toString(), group })),
  );
  const entriesByDate = Map.groupBy(dayEntries, ({ date }) => date);
  return sortBy([...entriesByDate], [([date]) => date]).map(([date, entries]) =>
    DailyCompletion.create({
      userId: params.userId,
      date: Temporal.PlainDate.from(date),
      categoryBreakdown: countByCategory(entries.map(({ group }) => group)),
    }),
  );
}

/** 할 일을 모두 끝낸 날 수(달력의 물고기 개수) */
export function countCompleteDays(completions: readonly DailyCompletion[]): number {
  return completions.filter((completion) => completion.isComplete()).length;
}
