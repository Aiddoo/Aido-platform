import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { clamp } from 'es-toolkit';

import type { CompletionsByDate } from '../domains/daily-completions.model';
import type { CalendarViewMode } from '../schemas/calendar-view-mode-storage.schema';
import type { MarkPoint } from './calendar-completion-mark.geometry';
import { type CompletionMark, getCompletionMark } from './calendar-completion-mark.view-model';
import type { CalendarDayCell } from './calendar-month.view-model';

/** 날짜 칸 줄의 좌우 여백(HStack px) */
export const CALENDAR_GRID_PADDING_X = 8;

interface CalendarRowMetrics {
  /** 글자를 키워도 칸은 그대로이고 숫자만 커진다 */
  height: number;
  numberCenterY: number;
  /** 오늘 고리와 고른 날 원의 지름 */
  numberCircleSize: number;
  markCenterY: number;
  maxMarkScale: number;
}

/** 표시는 자기 날짜에 붙고 다음 줄과는 그보다 멀어, 어느 날의 실인지 헷갈리지 않는다 */
export const CALENDAR_ROW_METRICS = {
  week: {
    height: 70,
    numberCenterY: 19,
    numberCircleSize: 36,
    markCenterY: 54,
    maxMarkScale: 1.2,
  },
  month: {
    height: 64,
    numberCenterY: 15,
    numberCircleSize: 30,
    markCenterY: 42.5,
    maxMarkScale: 0.9,
  },
} as const satisfies Record<CalendarViewMode, CalendarRowMetrics>;

/** 이 폭의 칸에서 표시가 가장 크다. 더 좁으면 옆 칸과 닿지 않게 줄인다 */
const FULL_MARK_CELL_WIDTH = 42;
/** 옆 칸의 표시와 띄우는 폭 */
const MARK_GAP = 6;

export function getCalendarCellWidth(pageWidth: number): number {
  return (pageWidth - CALENDAR_GRID_PADDING_X * 2) / DAYS_PER_WEEK;
}

export function getMarkScale(viewMode: CalendarViewMode, cellWidth: number): number {
  const { maxMarkScale } = CALENDAR_ROW_METRICS[viewMode];
  const availableRatio = (cellWidth - MARK_GAP) / (FULL_MARK_CELL_WIDTH - MARK_GAP);

  return maxMarkScale * clamp(availableRatio, 1);
}

/** 날짜 칸 줄들의 왼쪽 위를 (0, 0)으로 본 자리에 놓은 하루 표시 */
export interface PlacedMark extends MarkPoint {
  dateKey: DateKey;
  mark: CompletionMark;
  /** 보고 있는 달 밖의 날은 흐리게 그린다 */
  isFaded: boolean;
}

interface PlaceMarksInput {
  weeks: readonly CalendarDayCell[][];
  completions: CompletionsByDate;
  viewMode: CalendarViewMode;
  cellWidth: number;
}

/** 표시가 있는 날만 자기 칸의 가운데에 놓는다 */
export function placeMarks({
  weeks,
  completions,
  viewMode,
  cellWidth,
}: PlaceMarksInput): PlacedMark[] {
  const { height, markCenterY } = CALENDAR_ROW_METRICS[viewMode];

  return weeks.flatMap((week, weekIndex) =>
    week.flatMap(({ dateKey, isOutsideMonth }, dayIndex) => {
      const completion = completions[dateKey];
      const mark = completion == null ? null : getCompletionMark(completion);
      if (mark == null) {
        return [];
      }
      return [
        {
          x: CALENDAR_GRID_PADDING_X + cellWidth * (dayIndex + 0.5),
          y: height * weekIndex + markCenterY,
          dateKey,
          mark,
          isFaded: isOutsideMonth,
        },
      ];
    }),
  );
}
