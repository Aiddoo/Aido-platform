import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { fromEpochMs, toEpochMs } from '@src/shared/date/instant';
import { toDateKey, toHHmm, toZonedInstant } from '@src/shared/date/zoned';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import { useSuspenseQuery } from '@tanstack/react-query';

import { getMaxReminderMinutes, getReminderAtMs } from '../domains/todo-reminder.model';

export interface TodoReminderClockOptions {
  startDate: DateKey;
  /** 할 일의 시각(HH:mm) */
  time: string;
  isRecurring: boolean;
}

/** 고르고 있는 시각에서 센 알림의 범위와 글자. 시간 고르기와 알림 직접 고르기가 같은 시계를 본다 */
export function useTodoReminderClock({ startDate, time, isRecurring }: TodoReminderClockOptions) {
  const { t } = useTranslation('todo');
  const {
    data: { timeFormat },
  } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const { timezone } = dateFormatContext;
  const nowMs = toEpochMs(useMinuteNow());
  const startsAtMs = toEpochMs(toZonedInstant({ date: startDate, time, timezone }));

  const formatInstant = (instantMs: number) =>
    formatHHmmTime(toHHmm(fromEpochMs(instantMs), timezone), timeFormat, dateFormatContext);

  return {
    startsAtMs,
    nowMs,
    maxMinutes: getMaxReminderMinutes({ startsAtMs, nowMs, isRecurring }),
    startLabel: formatInstant(startsAtMs),
    /** 알림이 울리는 시각. 자정을 넘으면 전날이다 */
    formatReminderTime: (minutes: number) => {
      const reminderAtMs = getReminderAtMs(startsAtMs, minutes);
      const label = formatInstant(reminderAtMs);
      return toDateKey(fromEpochMs(reminderAtMs), timezone) < startDate
        ? t('reminders.previous', { time: label })
        : label;
    },
    formatReminderOffset: (minutes: number) =>
      minutes % MINUTES_PER_HOUR === 0
        ? t('reminders.hours', { count: minutes / MINUTES_PER_HOUR })
        : t('reminders.minutes', { minutes }),
  };
}
