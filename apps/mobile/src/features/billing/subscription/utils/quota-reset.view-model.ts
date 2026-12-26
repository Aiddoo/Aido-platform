import type { Instant } from '@src/shared/date/instant';
import { calculateCalendarDaysLeft } from '@src/shared/date/zoned';

/** 다시 차는 날을 "오늘"·"내일"로 부를지, 날짜로 적을지 */
export function getQuotaResetDay(
  resetsAt: Instant,
  { now, timezone }: { now: Instant; timezone: string },
): 'today' | 'tomorrow' | 'later' {
  const daysLeft = calculateCalendarDaysLeft(resetsAt, now, timezone);
  if (daysLeft === 0) {
    return 'today';
  }
  return daysLeft === 1 ? 'tomorrow' : 'later';
}
