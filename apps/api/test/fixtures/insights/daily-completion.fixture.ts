import {
  type DailyCompletionRangeReadModel,
  toDailyCompletionRangeReadModel,
} from "#api/modules/insights/daily-completions/application/read-models/daily-completion-range.read-model";
import {
  type CategoryCompletion,
  DailyCompletion,
} from "#api/modules/insights/daily-completions/domain/daily-completion.aggregate";
import { DateRange } from "#api/modules/insights/daily-completions/domain/date-range.vo";
import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export const DAILY_COMPLETION_FIXTURE_NOW = Temporal.Instant.from("2028-02-29T12:00:00Z");
export const DAILY_COMPLETION_FIXTURE_USER_ID = "clz7x5p8k0001qz0z8z8z8z8z";
export const DAILY_COMPLETION_FIXTURE_FRIEND_ID = "clz7x5p8k0002qz0z8z8z8z8z";

export function calendarDate(isoDate: string): Temporal.PlainDate {
  return Temporal.PlainDate.from(isoDate);
}

export function createDateRangeFixture(start = "2028-02-01", end = "2028-02-29"): DateRange {
  return DateRange.create(calendarDate(start), calendarDate(end));
}

export function createCategoryCompletionFixture(
  overrides: Partial<CategoryCompletion> = {},
): CategoryCompletion {
  return {
    categoryId: TodoCategoryId.reconstitute(1),
    color: "#123456",
    totalTodos: 3,
    completedTodos: 3,
    ...overrides,
  };
}

// 일일 완료 현황은 저장하지 않아 복원하지 않고 집계와 같은 create로 만든다
export function createDailyCompletionFixture(
  overrides: {
    readonly date?: Temporal.PlainDate;
    readonly categoryBreakdown?: readonly CategoryCompletion[];
  } = {},
): DailyCompletion {
  return DailyCompletion.create({
    userId: UserId.reconstitute(DAILY_COMPLETION_FIXTURE_USER_ID),
    date: calendarDate("2028-02-29"),
    categoryBreakdown: [createCategoryCompletionFixture()],
    ...overrides,
  });
}

export function createDailyCompletionRangeFixture(
  overrides: { readonly range?: DateRange; readonly completions?: readonly DailyCompletion[] } = {},
): DailyCompletionRangeReadModel {
  return toDailyCompletionRangeReadModel(
    overrides.range ?? createDateRangeFixture(),
    overrides.completions ?? [createDailyCompletionFixture()],
  );
}

/** 저장소 계약과 InMemory 저장소에 심는 planning 할 일 한 개 */
export interface TodoSeed {
  readonly userId: string;
  readonly startDate: Temporal.PlainDate;
  readonly endDate: Temporal.PlainDate | null;
  readonly completed: boolean;
  /** 카테고리는 사용자 한 명의 것이라 다른 사용자의 할 일에는 다른 번호를 준다 */
  readonly categoryId: number;
  readonly categoryColor: string;
  readonly isPublic: boolean;
}

export function createTodoSeedFixture(overrides: Partial<TodoSeed> = {}): TodoSeed {
  return {
    userId: DAILY_COMPLETION_FIXTURE_USER_ID,
    startDate: calendarDate("2028-02-29"),
    endDate: null,
    completed: false,
    categoryId: 1,
    categoryColor: "#FF6B43",
    isPublic: true,
    ...overrides,
  };
}
