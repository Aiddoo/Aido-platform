import { MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { t } from '@src/shared/i18n';

/** 시작보다 얼마나 앞인지. "10분 전", "1시간 전" */
export function formatReminderOffset(minutes: number): string {
  return minutes % MINUTES_PER_HOUR === 0
    ? t('todo:reminders.hours', { count: minutes / MINUTES_PER_HOUR })
    : t('todo:reminders.minutes', { minutes });
}
