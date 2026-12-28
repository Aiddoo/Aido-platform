import { type DateKey, getMonthStartDateKey, addMonthsToDateKey } from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  VStack,
  ArrowLeftIcon,
  ArrowRightIcon,
  Box,
  IconButton,
  Text,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import { useMemo, useState, memo } from 'react';

import { PICKER_DATE_CELL_HEIGHT, PICKER_MONTH_HEIGHT } from '../constants/todo.constants';
import {
  type CalendarDayType,
  DAY_TYPE_COLOR,
  getPickerDayType,
} from '../utils/calendar-day.view-model';
import { getMonthWeeks } from '../utils/calendar-month.view-model';
import { WeekdayRow } from './calendar/weekday-row';

interface DatePickerCalendarProps {
  /** 아직 고르지 않았으면 null이다. 아무 날도 칠하지 않는다 */
  value: DateKey | null;
  onChange: (dateKey: DateKey) => void;
  /** 그날을 포함해 고를 수 있다. 없으면 막지 않는다 */
  minimum?: DateKey | null;
  maximum?: DateKey | null;
}

/** 날짜 하나를 고르는 한 달 달력. 처음에는 고른 날의 달을, 없으면 고를 수 있는 첫날이나 오늘의 달을 보인다 */
export function DatePickerCalendar({ value, onChange, minimum, maximum }: DatePickerCalendarProps) {
  const todayKey = useTodayKey();
  const { locale, timezone } = useDateFormatContext();
  const [monthKey, setMonthKey] = useState(() =>
    getMonthStartDateKey(value ?? minimum ?? todayKey),
  );
  // 달·언어가 같으면 칸 글자를 다시 만들지 않아 날짜를 눌러도 Intl을 부르지 않는다
  const weeks = useMemo(
    () => getMonthWeeks(monthKey, { locale, timezone }),
    [monthKey, locale, timezone],
  );

  return (
    <VStack gap={4}>
      <DatePickerCalendar.MonthBar value={monthKey} onChange={setMonthKey} />

      <WeekdayRow />

      <VStack className="px-2" style={{ height: PICKER_MONTH_HEIGHT }}>
        {weeks.map((week, weekIndex) => (
          // 주 순서는 고정되어 index가 안정적인 key다.
          <HStack key={weekIndex}>
            {week.map(({ dateKey, dayNumber, label, dayOfWeek, isOutsideMonth }) => {
              if (isOutsideMonth) {
                return <DatePickerCalendar.EmptyDay key={dateKey} />;
              }
              const isInRange =
                (minimum == null || minimum <= dateKey) && (maximum == null || dateKey <= maximum);

              return (
                <PickerDateCell
                  key={dateKey}
                  dateKey={dateKey}
                  dayNumber={dayNumber}
                  label={label}
                  dayType={getPickerDayType({
                    dayOfWeek,
                    isSelected: dateKey === value,
                    isToday: dateKey === todayKey,
                  })}
                  isDisabled={!isInRange}
                  onPress={onChange}
                />
              );
            })}
          </HStack>
        ))}
      </VStack>
    </VStack>
  );
}

interface PickerDateCellProps {
  dateKey: DateKey;
  dayNumber: string;
  /** 읽어 줄 날짜. 달을 그릴 때 한 번 만들어 칸에서 Intl을 부르지 않는다 */
  label: string;
  /** 고른 날·오늘·주말 가운데 하나. 색과 테두리를 함께 정한다 */
  dayType: CalendarDayType;
  /** 고를 수 없는 날(반복 시작 전) */
  isDisabled?: boolean;
  onPress: (dateKey: DateKey) => void;
}

// 날짜·반복 피커가 함께 쓰는 칸. 고른 날이 바뀌면 값이 바뀐 칸만 다시 그리고 칸 안에서 훅·날짜 계산을 하지 않는다
const PickerDateCell = memo(function PickerDateCell({
  dateKey,
  dayNumber,
  label,
  dayType,
  isDisabled = false,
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
          color={!isSelected && isDisabled ? 'muted' : DAY_TYPE_COLOR[dayType]}
        >
          {dayNumber}
        </Text>
      </Box>
    </PressableFeedback>
  );
});

// 보고 있는 달 밖의 칸. 자리만 잡아 주 줄의 칸 폭을 맞춘다
function DatePickerCalendarEmptyDay() {
  return <Box className="flex-1" style={{ height: PICKER_DATE_CELL_HEIGHT }} />;
}
DatePickerCalendar.EmptyDay = DatePickerCalendarEmptyDay;

interface DatePickerCalendarMonthBarProps {
  /** 보이는 달의 1일 */
  value: DateKey;
  onChange: (monthKey: DateKey) => void;
}

/** 보이는 달의 이름과 이전·다음 달 버튼 */
function DatePickerCalendarMonthBar({ value, onChange }: DatePickerCalendarMonthBarProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();

  return (
    <HStack align="center">
      <Text size="b2" weight="bold" className="flex-1 px-2">
        {formatDateKeyLabel(value, 'yearMonth', dateFormatContext)}
      </Text>
      <IconButton
        accessibilityLabel={t('calendar.previousMonth')}
        icon={
          <ArrowLeftIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-muted"
          />
        }
        onPress={() => onChange(addMonthsToDateKey(value, -1))}
      />
      <IconButton
        accessibilityLabel={t('calendar.nextMonth')}
        icon={
          <ArrowRightIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-muted"
          />
        }
        onPress={() => onChange(addMonthsToDateKey(value, 1))}
      />
    </HStack>
  );
}
DatePickerCalendar.MonthBar = DatePickerCalendarMonthBar;
