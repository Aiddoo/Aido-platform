import { SECOND_MS, SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';

type HeardDuration =
  | { unit: 'seconds'; seconds: number }
  | { unit: 'minutes'; minutes: number }
  | { unit: 'minutesSeconds'; minutes: number; seconds: number };

/** "15초", "3분", "2분 5초"처럼 말할 길이. 0초라고 말하지 않게 1초부터 센다 */
export function getHeardDuration(durationMs: number): HeardDuration {
  const totalSeconds = Math.max(1, Math.floor(durationMs / SECOND_MS));
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  if (minutes === 0) {
    return { unit: 'seconds', seconds };
  }
  return seconds === 0
    ? { unit: 'minutes', minutes }
    : { unit: 'minutesSeconds', minutes, seconds };
}
