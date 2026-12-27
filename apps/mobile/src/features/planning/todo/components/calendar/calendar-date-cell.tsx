import type { DateKey } from '@src/shared/date/date-key';
import { Box, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import { memo } from 'react';

import type { CalendarViewMode } from '../../schemas/calendar-view-mode-storage.schema';
import { type CalendarDayType, DAY_TYPE_COLOR } from '../../utils/calendar-day.view-model';
import { CALENDAR_ROW_METRICS } from '../../utils/calendar-grid.geometry';
import type { CalendarDayCell } from '../../utils/calendar-month.view-model';

interface CalendarDateCellProps {
  viewMode: CalendarViewMode;
  day: CalendarDayCell;
  dayType: CalendarDayType;
  isSelected: boolean;
  isToday: boolean;
  /** 날짜 이름 뒤에 읽어 줄 그날의 사정. "할 일 6개 중 4개 완료, 오늘"이고 없으면 없다 */
  valueText: string | undefined;
  onSelect: (dateKey: DateKey) => void;
  onPrefetch: ((dateKey: DateKey) => void) | undefined;
}

/** 칸이 많아 쪽이 route와 문구를 한 번 읽고 파생 값만 넘긴다. 날짜를 바꾸면 선택이 바뀐 칸만 다시 그린다 */
export const CalendarDateCell = memo(function CalendarDateCell({
  viewMode,
  day,
  dayType,
  isSelected,
  isToday,
  valueText,
  onSelect,
  onPrefetch,
}: CalendarDateCellProps) {
  const { height, numberCenterY, numberCircleSize } = CALENDAR_ROW_METRICS[viewMode];

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={day.label}
      accessibilityValue={valueText == null ? undefined : { text: valueText }}
      accessibilityState={{ selected: isSelected }}
      onPressIn={() => onPrefetch?.(day.dateKey)}
      onPress={() => onSelect(day.dateKey)}
      style={{ height, paddingTop: numberCenterY - numberCircleSize / 2 }}
      className={cn('flex-1 items-center', day.isOutsideMonth && 'opacity-36')}
    >
      {/* Android는 바탕 없는 칸을 뷰로 만들지 않아, 고를 때 바탕만 넘어가고 둥글기를 잃는다 */}
      <Box
        collapsable={false}
        style={{ width: numberCircleSize, height: numberCircleSize }}
        className={cn(
          'items-center justify-center rounded-full',
          isToday && 'border-2 border-accent',
          isSelected && 'bg-accent',
        )}
      >
        <Text
          size="b1"
          weight={isSelected || isToday ? 'bold' : 'semibold'}
          color={DAY_TYPE_COLOR[dayType]}
          className="tabular-nums"
        >
          {day.dayNumber}
        </Text>
      </Box>
    </PressableFeedback>
  );
});
