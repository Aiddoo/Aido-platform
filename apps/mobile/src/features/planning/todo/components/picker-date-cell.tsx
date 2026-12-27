import type { DateKey } from '@src/shared/date/date-key';
import { Box, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import { memo } from 'react';

import { PICKER_DATE_CELL_HEIGHT } from '../constants/todo.constants';
import { type CalendarDayType, DAY_TYPE_COLOR } from '../utils/calendar-day.view-model';

interface PickerDateCellProps {
  dateKey: DateKey;
  dayNumber: string;
  /** 읽어 줄 날짜. 달을 그릴 때 한 번 만들어 칸에서 Intl을 부르지 않는다 */
  label: string;
  /** 고른 날·오늘·주말 가운데 하나. 색과 테두리를 함께 정한다 */
  dayType: CalendarDayType;
  /** 고를 수 없는 날(반복 시작 전) */
  isDisabled?: boolean;
  /** 기간 안이지만 반복하지 않는 날 */
  isDimmed?: boolean;
  onPress: (dateKey: DateKey) => void;
}

// 날짜·반복 피커가 함께 쓰는 칸. 고른 날이 바뀌면 값이 바뀐 칸만 다시 그리고 칸 안에서 훅·날짜 계산을 하지 않는다
export function PickerDateCell(props: PickerDateCellProps) {
  return <MemoizedDateCell {...props} />;
}

const MemoizedDateCell = memo(function DateCell({
  dateKey,
  dayNumber,
  label,
  dayType,
  isDisabled = false,
  isDimmed = false,
  onPress,
}: PickerDateCellProps) {
  const isSelected = dayType === 'selected';
  const isToday = dayType === 'today';

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected, disabled: isDisabled }}
      onPress={() => onPress(dateKey)}
      style={{ height: PICKER_DATE_CELL_HEIGHT }}
      isDisabled={isDisabled}
      className={cn('relative flex-1 items-center justify-center', isDisabled && 'opacity-36')}
    >
      <Box
        className={cn(
          'z-10 size-8 items-center justify-center rounded-full',
          isSelected && 'bg-accent',
          isToday && !isDisabled && 'border-2 border-accent',
        )}
      >
        {/* 주황 면 위의 흰 글자는 크고 굵어야 읽힌다(design-tokens의 대비) */}
        <Text
          size="b1"
          weight={isSelected || isToday ? 'bold' : 'medium'}
          className="tabular-nums"
          color={!isSelected && (isDisabled || isDimmed) ? 'muted' : DAY_TYPE_COLOR[dayType]}
        >
          {dayNumber}
        </Text>
      </Box>
    </PressableFeedback>
  );
});

// 보고 있는 달 밖의 칸. 자리만 잡아 주 줄의 칸 폭을 맞춘다
function PickerDateCellPlaceholder() {
  return <Box className="flex-1" style={{ height: PICKER_DATE_CELL_HEIGHT }} />;
}
PickerDateCell.Placeholder = PickerDateCellPlaceholder;
