import { SECOND_MS } from '@src/shared/constants/time-units';

export type ToastDuration = number | 'persistent';

/** 읽고 누를 것이 많을수록 오래 둔다 */
const TOAST_DURATION_MS = {
  label: 3 * SECOND_MS,
  description: 5 * SECOND_MS,
  action: 6 * SECOND_MS,
} as const;

interface ToastDurationInput {
  hasDescription: boolean;
  hasAction: boolean;
  isScreenReaderEnabled: boolean;
}

/** 스크린리더로는 읽고 버튼까지 옮겨 가는 시간을 정할 수 없어 버튼이 있으면 저절로 닫지 않는다 */
export function getToastDuration({
  hasDescription,
  hasAction,
  isScreenReaderEnabled,
}: ToastDurationInput): ToastDuration {
  if (hasAction) {
    return isScreenReaderEnabled ? 'persistent' : TOAST_DURATION_MS.action;
  }

  return hasDescription ? TOAST_DURATION_MS.description : TOAST_DURATION_MS.label;
}
