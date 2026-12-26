import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey, getMondayOfDateKey } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { SheetHeaderLayout, VStack } from '@src/shared/ui';
import { useState } from 'react';

import { DatePickerCalendar } from './date-picker-calendar';
import { PickerChips } from './picker-chips';
import { PickerTitleBar } from './picker-title-bar';

interface TodoDatePickerProps {
  value: DateKey;
  onChange: (dateKey: DateKey) => void;
  onCancel: () => void;
}

/** 어디를 눌러도 그 날짜로 바로 정해진다 */
export function TodoDatePicker({ value, onChange, onCancel }: TodoDatePickerProps) {
  const { t } = useTranslation(['todo', 'common']);
  // 저장하고 닫히는 시트에서도 누른 날이 바로 칠해진다
  const [selectedDate, setSelectedDate] = useState(value);
  const todayKey = useTodayKey();
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const nextMondayKey = addDaysToDateKey(getMondayOfDateKey(todayKey), DAYS_PER_WEEK);

  const selectDate = (dateKey: DateKey) => {
    setSelectedDate(dateKey);
    onChange(dateKey);
  };

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('picker.dateTitle')} onCancel={onCancel} />}
    >
      <VStack gap={12}>
        <PickerChips accessibilityLabel={t('picker.quickDates')} selectedKeys={[selectedDate]}>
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

        <DatePickerCalendar value={selectedDate} onChange={selectDate} />
      </VStack>
    </SheetHeaderLayout>
  );
}
