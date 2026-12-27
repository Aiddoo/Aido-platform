import { ACCOUNT_DELETION } from '@aido/api/vocabulary';
import { DAY_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, type Instant, toEpochMs } from '@src/shared/date/instant';

const RESTORE_WINDOW_MS = ACCOUNT_DELETION.GRACE_PERIOD_DAYS * DAY_MS;

/** 탈퇴를 되돌릴 수 있는 마지막 순간. 서버는 기간이 꽉 찬 순간부터 복구를 받지 않아 그 직전이다 */
export function getLastRestorableAt(deletedAt: Instant): Instant {
  return fromEpochMs(toEpochMs(deletedAt) + RESTORE_WINDOW_MS - 1);
}
