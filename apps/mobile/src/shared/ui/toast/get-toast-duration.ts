import { SECOND_MS } from '@src/shared/constants/time-units';

/** 읽고 누를 것이 많을수록 오래 둔다 */
const TOAST_DURATION_MS = {
  label: 3 * SECOND_MS,
  description: 5 * SECOND_MS,
  action: 6 * SECOND_MS,
} as const;

/** 스크린리더는 앞 문장을 마저 읽고 버튼까지 옮겨 간다. 끝없이 두면 다른 화면에서 지난 일을 되돌릴 수 있어 시간을 정해 둔다 */
const SCREEN_READER_TOAST_DURATION_MS = {
  label: 6 * SECOND_MS,
  description: 10 * SECOND_MS,
  action: 30 * SECOND_MS,
} as const satisfies Record<keyof typeof TOAST_DURATION_MS, number>;

interface ToastDurationInput {
  hasDescription: boolean;
  hasAction: boolean;
  isScreenReaderEnabled: boolean;
}

export function getToastDurationMs({
  hasDescription,
  hasAction,
  isScreenReaderEnabled,
}: ToastDurationInput): number {
  const durationMs = isScreenReaderEnabled ? SCREEN_READER_TOAST_DURATION_MS : TOAST_DURATION_MS;
  if (hasAction) {
    return durationMs.action;
  }

  return hasDescription ? durationMs.description : durationMs.label;
}
