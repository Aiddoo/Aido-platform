import { SECOND_MS } from '@src/shared/constants/time-units';
import {
  diffMs,
  fromEpochMs,
  hasInstantPassed,
  type Instant,
  toEpochMs,
} from '@src/shared/date/instant';

/** 서버는 한 요청으로 끝내 어디까지 했는지 알리지 않는다. 보통 1분이 안 걸려 그 안에서 말만 바꾼다 */
const TODOS_STAGE_AT_MS = 15 * SECOND_MS;
/** 서버가 끊긴 시도를 이어받는 120초가 지났다. 붙잡지 않고 닫아도 된다고 말한다 */
const SLOW_STAGE_AT_MS = 125 * SECOND_MS;
/** 두 순간이 모두 이 간격으로 떨어져 말이 제때 바뀐다 */
export const DIGEST_STAGE_TICK_MS = 5 * SECOND_MS;

type DigestStage = 'keyPoints' | 'todos' | 'slow';

/** 마지막 말로 바뀌는 순간. 그 뒤로는 시계를 볼 일이 없다 */
export function getDigestSlowAt(sentAt: Instant): Instant {
  return fromEpochMs(toEpochMs(sentAt) + SLOW_STAGE_AT_MS);
}

export function getDigestStage(sentAt: Instant, now: Instant): DigestStage {
  if (hasInstantPassed(getDigestSlowAt(sentAt), now)) {
    return 'slow';
  }
  return diffMs(now, sentAt) < TODOS_STAGE_AT_MS ? 'keyPoints' : 'todos';
}
