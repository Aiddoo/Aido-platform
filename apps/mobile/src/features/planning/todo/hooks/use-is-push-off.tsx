import { createContext, use } from 'react';

export const PushOffContext = createContext(false);

/** 알림이 꺼진 기기인지 */
export function useIsPushOff(): boolean {
  return use(PushOffContext);
}
