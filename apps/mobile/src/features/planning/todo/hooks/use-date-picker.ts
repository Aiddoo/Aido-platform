import { getMonthStartDateKey, type DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMemo, useState } from 'react';

import { type CalendarDayCell, getMonthWeeks } from '../utils/calendar-month.view-model';

/** 반복 달력의 보이는 달. 반복 시트가 폼 달력에 통째로 넘긴다 */
export interface DatePicker {
  /** 보이는 달의 1일 */
  displayMonthKey: DateKey;
  weeks: CalendarDayCell[][];
  showMonth: (monthKey: DateKey) => void;
}

interface UseDatePickerOptions {
  /** 처음 보이는 달의 아무 날 */
  initialDateKey: DateKey;
}

export function useDatePicker({ initialDateKey }: UseDatePickerOptions): DatePicker {
  const { locale, timezone } = useDateFormatContext();
  const [displayMonthKey, setDisplayMonthKey] = useState(() =>
    getMonthStartDateKey(initialDateKey),
  );

  // 달·언어가 같으면 칸 글자를 다시 만들지 않아 날짜를 눌러도 Intl을 부르지 않는다
  const weeks = useMemo(
    () => getMonthWeeks(displayMonthKey, { locale, timezone }),
    [displayMonthKey, locale, timezone],
  );

  return { displayMonthKey, weeks, showMonth: setDisplayMonthKey };
}
