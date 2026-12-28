import type {
  CategoryCompletionPrimitives,
  DailyCompletion,
} from "../../domain/daily-completion.aggregate.js";
import { countCompleteDays } from "../../domain/daily-completion.domain-service.js";
import type { DateRange } from "../../domain/date-range.vo.js";

interface DailyCompletionReadModel {
  readonly date: Temporal.PlainDate;
  readonly totalTodos: number;
  readonly completedTodos: number;
  readonly isComplete: boolean;
  readonly completionRate: number;
  readonly categoryColors: readonly string[];
  readonly categoryBreakdown: readonly CategoryCompletionPrimitives[];
}

export interface DailyCompletionRangeReadModel {
  readonly range: DateRange;
  /** 여러 날 할 일은 구간 안의 모든 날에 들어 있다 */
  readonly completions: readonly DailyCompletionReadModel[];
  readonly totalCompleteDays: number;
}

function toDailyCompletionReadModel(completion: DailyCompletion): DailyCompletionReadModel {
  const { date, totalTodos, completedTodos, categoryColors, categoryBreakdown } =
    completion.toPrimitives();
  return {
    date,
    totalTodos,
    completedTodos,
    isComplete: completion.isComplete(),
    completionRate: completion.completionRate,
    categoryColors,
    categoryBreakdown,
  };
}

export function toDailyCompletionRangeReadModel(
  range: DateRange,
  completions: readonly DailyCompletion[],
): DailyCompletionRangeReadModel {
  return {
    range,
    completions: completions.map(toDailyCompletionReadModel),
    totalCompleteDays: countCompleteDays(completions),
  };
}

function toDailySummary(completion: DailyCompletionReadModel) {
  return {
    date: completion.date.toString(),
    totalTodos: completion.totalTodos,
    completedTodos: completion.completedTodos,
    isComplete: completion.isComplete,
    completionRate: completion.completionRate,
    categoryColors: [...completion.categoryColors],
    categoryBreakdown: completion.categoryBreakdown.map((category) => ({
      categoryId: category.categoryId,
      color: category.color,
      totalTodos: category.totalTodos,
      completedTodos: category.completedTodos,
    })),
  };
}

// 캐시와 응답은 같은 날짜·완료 내역을 직렬화한다. 앱 버전별 호환 필드는 HTTP 매퍼에서 더한다.
export function toDailyCompletionSnapshot(result: DailyCompletionRangeReadModel) {
  return {
    completions: result.completions.map(toDailySummary),
    totalCompleteDays: result.totalCompleteDays,
    dateRange: {
      startDate: result.range.start.toString(),
      endDate: result.range.end.toString(),
    },
  };
}
