import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey, getMondayOfDateKey } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { HStack, SheetHeaderLayout, VStack } from '@src/shared/ui';

import { PICKER_MONTH_HEIGHT } from '../constants/todo.constants';
import { useDatePicker } from '../hooks/use-date-picker';
import { getPickerDayType } from '../utils/calendar-day.view-model';
import type { CalendarDayCell } from '../utils/calendar-month.view-model';
import { WeekdayRow } from './calendar/weekday-row';
import { PickerChips } from './picker-chips';
import { PickerDateCell } from './picker-date-cell';
import { PickerMonthBar } from './picker-month-bar';
import { PickerTitleBar } from './picker-title-bar';

interface TodoDatePickerProps {
  value: DateKey;
  onChange: (dateKey: DateKey) => void;
  onCancel: () => void;
}

/** 어디를 눌러도 그 날짜로 바로 정해진다 */
export function TodoDatePicker({ value, onChange, onCancel }: TodoDatePickerProps) {
  const { t } = useTranslation(['todo', 'common']);
  const picker = useDatePicker({ initialDateKey: value });
  const todayKey = useTodayKey();
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const nextMondayKey = addDaysToDateKey(getMondayOfDateKey(todayKey), DAYS_PER_WEEK);

  // 저장하고 닫히는 시트에서도 누른 날이 바로 칠해진다
  const selectDate = (dateKey: DateKey) => {
    picker.selectDate(dateKey);
    onChange(dateKey);
  };

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('picker.dateTitle')} onCancel={onCancel} />}
    >
      <VStack gap={12}>
        <PickerChips
          accessibilityLabel={t('picker.quickDates')}
          selectedKeys={[picker.selectedDateKey]}
        >
          <PickerChips.Item
            id={todayKey}
            label={t('common:relativeDay.today')}
            onPress={() => selectDate(todayKey)}
          />
          <PickerChips.Item
            id={tomorrowKey}
            label={t('common:relativeDay.tomorrow')}
            onPress={() => selectDate(tomorrowKey)}
          />
          {/* 일요일에는 내일이 다음 주 월요일이다 */}
          {nextMondayKey !== tomorrowKey && (
            <PickerChips.Item
              id={nextMondayKey}
              label={t('picker.nextMonday')}
              onPress={() => selectDate(nextMondayKey)}
            />
          )}
        </PickerChips>

        <DatePickerCalendar
          displayMonthKey={picker.displayMonthKey}
          weeks={picker.weeks}
          selectedDateKey={picker.selectedDateKey}
          onPreviousMonth={picker.goToPreviousMonth}
          onNextMonth={picker.goToNextMonth}
          onSelect={selectDate}
        />
      </VStack>
    </SheetHeaderLayout>
  );
}

interface DatePickerCalendarProps {
  /** 보이는 달의 1일 */
  displayMonthKey: DateKey;
  weeks: readonly (readonly CalendarDayCell[])[];
  selectedDateKey: DateKey;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onSelect: (dateKey: DateKey) => void;
  /** 그날을 포함해 고를 수 있다. 없으면 막지 않는다 */
  minimumDateKey?: DateKey;
  maximumDateKey?: DateKey;
}

/** 캘린더 가져오기 기간 시트도 같은 달력을 쓴다 */
export function DatePickerCalendar({
  displayMonthKey,
  weeks,
  selectedDateKey,
  onPreviousMonth,
  onNextMonth,
  onSelect,
  minimumDateKey,
  maximumDateKey,
}: DatePickerCalendarProps) {
  const todayKey = useTodayKey();

  return (
    <VStack gap={4}>
      <PickerMonthBar
        displayMonthKey={displayMonthKey}
        onPreviousMonth={onPreviousMonth}
        onNextMonth={onNextMonth}
      />

      <WeekdayRow />

      <VStack style={{ height: PICKER_MONTH_HEIGHT }}>
        {weeks.map((week, weekIndex) => (
          // 주 순서는 고정되어 index가 안정적인 key다.
          <HStack key={weekIndex}>
            {week.map(({ dateKey, dayNumber, label, dayOfWeek, isOutsideMonth }) => {
              if (isOutsideMonth) {
                return <PickerDateCell.Placeholder key={dateKey} />;
              }
              const isSelected = dateKey === selectedDateKey;
              const isToday = dateKey === todayKey;
              const isInRange =
                (minimumDateKey == null || minimumDateKey <= dateKey) &&
                (maximumDateKey == null || dateKey <= maximumDateKey);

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
                  onPress={onSelect}
                />
              );
            })}
          </HStack>
        ))}
      </VStack>
    </VStack>
  );
}
