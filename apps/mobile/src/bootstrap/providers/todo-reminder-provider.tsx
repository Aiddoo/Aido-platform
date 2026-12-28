import { useIsPushReminderOff } from '@src/features/notification/hooks/use-is-push-reminder-off';
import { PushOffContext } from '@src/features/planning/todo/hooks/use-is-push-off';
import type { PropsWithChildren } from 'react';

// 시트와 딥링크도 피드와 같은 판단을 받는다. 할 일은 알림 기능을 역으로 참조하지 않는다.
export function TodoReminderProvider({ children }: PropsWithChildren) {
  const isPushOff = useIsPushReminderOff();
  return <PushOffContext value={isPushOff}>{children}</PushOffContext>;
}
