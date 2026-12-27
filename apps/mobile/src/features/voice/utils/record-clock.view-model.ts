import { SECOND_MS } from '@src/shared/constants/time-units';

/** 끝나기 이만큼 앞에서는 남은 시간 대신 곧 끝난다고 말한다 */
const ENDS_SOON_SECONDS = 10;

export type RecordTimeLeft =
  | { type: 'remaining'; remainingMs: number }
  | { type: 'ends-soon'; seconds: number };

/** 한 번의 길이에 끝이 없으면 null이다. 남은 시간은 올림한다. 시작하자마자 한 칸 줄어 보이거나 0:00에 아직 듣는 일이 없게 한다 */
export function findRecordTimeLeft(
  elapsedMs: number,
  limitMs: number | null,
): RecordTimeLeft | null {
  if (limitMs == null) {
    return null;
  }
  const seconds = Math.ceil(Math.max(0, limitMs - elapsedMs) / SECOND_MS);
  return seconds <= ENDS_SOON_SECONDS
    ? { type: 'ends-soon', seconds }
    : { type: 'remaining', remainingMs: seconds * SECOND_MS };
}
