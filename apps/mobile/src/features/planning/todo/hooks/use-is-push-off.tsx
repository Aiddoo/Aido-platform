import { createContext, type PropsWithChildren, use } from 'react';

const PushOffContext = createContext(false);

interface PushOffProviderProps extends PropsWithChildren {
  isPushOff: boolean;
}

/** 알림 권한은 위층 기능이라 할 일이 조회하지 못한다. 화면이 넘긴 값을 줄이 바로 읽게 해 묶음마다 넘기지 않는다 */
export function PushOffProvider({ isPushOff, children }: PushOffProviderProps) {
  return <PushOffContext value={isPushOff}>{children}</PushOffContext>;
}

/** 알림이 꺼진 기기인지 */
export function useIsPushOff(): boolean {
  return use(PushOffContext);
}
