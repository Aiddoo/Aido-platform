import { type DateKey, getMonthStartDateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { HStack, VStack } from '@src/shared/ui';
import { type ComponentProps, useMemo, useState } from 'react';

import { PICKER_MONTH_HEIGHT } from '../constants/todo.constants';
import { getPickerDayType } from '../utils/calendar-day.view-model';
import { getMonthWeeks } from '../utils/calendar-month.view-model';
import { WeekdayRow } from './calendar/weekday-row';
import { PickerDateCell } from './picker-date-cell';
import { PickerMonthBar } from './picker-month-bar';

interface DatePickerCalendarProps extends Omit<ComponentProps<typeof VStack>, 'children'> {
  value: DateKey;
  onChange: (dateKey: DateKey) => void;
  /** 그날을 포함해 고를 수 있다. 없으면 막지 않는다 */
  minimum?: DateKey | null;
  maximum?: DateKey | null;
}

/** 날짜 하나를 고르는 한 달 달력. 처음에는 고른 날의 달을 보인다 */
export function DatePickerCalendar({
  value,
  onChange,
  minimum,
  maximum,
  ...props
}: DatePickerCalendarProps) {
  const todayKey = useTodayKey();
  const { locale, timezone } = useDateFormatContext();
  const [monthKey, setMonthKey] = useState(() => getMonthStartDateKey(value));
  // 달·언어가 같으면 칸 글자를 다시 만들지 않아 날짜를 눌러도 Intl을 부르지 않는다
  const weeks = useMemo(
    () => getMonthWeeks(monthKey, { locale, timezone }),
    [monthKey, locale, timezone],
  );

  return (
    <VStack gap={4} {...props}>
      <PickerMonthBar value={monthKey} onChange={setMonthKey} />

      <WeekdayRow />

      <VStack style={{ height: PICKER_MONTH_HEIGHT }}>
        {weeks.map((week, weekIndex) => (
          // 주 순서는 고정되어 index가 안정적인 key다.
          <HStack key={weekIndex}>
            {week.map(({ dateKey, dayNumber, label, dayOfWeek, isOutsideMonth }) => {
              if (isOutsideMonth) {
                return <PickerDateCell.Placeholder key={dateKey} />;
              }
              const isSelected = dateKey === value;
              const isToday = dateKey === todayKey;
              const isInRange =
                (minimum == null || minimum <= dateKey) && (maximum == null || dateKey <= maximum);

              return (
                <PickerDateCell
                  key={dateKey}
                  dateKey={dateKey}
                  dayNumber={dayNumber}
                  label={label}
                  dayType={getPickerDayType({ dayOfWeek, isSelected, isToday })}
                  isSelected={isSelected}
                  isTodayHighlighted={!isSelected && isToday}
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
