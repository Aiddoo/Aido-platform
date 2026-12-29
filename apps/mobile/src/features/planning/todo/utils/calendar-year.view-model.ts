import type { YearMonth } from '@src/shared/date/calendar-year';

import { DailyCompletionPolicy } from '../domains/daily-completion.model';
import type { CompletionsByDate } from '../domains/daily-completions.model';

export function getCompleteDayCount(month: YearMonth, completions: CompletionsByDate): number {
  return month.days.filter(({ dateKey }) => completions[dateKey]?.isComplete).length;
}

export interface YearDayMark {
  monthIndex: number;
  cellIndex: number;
  color: string;
  isComplete: boolean;
}

/**
 * 할 일이 있던 지난날의 표시. 칸이 작아 그날 할 일이 가장 많은 카테고리 색 하나로 줄인다.
 * 오늘은 원으로, 앞날은 숫자만 그려 표시가 없다
 */
export function getYearDayMarks(
  months: readonly YearMonth[],
  completions: CompletionsByDate,
): YearDayMark[] {
  return months.flatMap(({ days }, monthIndex) =>
    days.flatMap(({ dateKey, cellIndex, period }) => {
      const completion = completions[dateKey];
      const category =
        completion == null ? null : DailyCompletionPolicy.findLargestCategory(completion);
      if (period !== 'past' || completion == null || category == null) {
        return [];
      }
      return [{ monthIndex, cellIndex, color: category.color, isComplete: completion.isComplete }];
    }),
  );
}
