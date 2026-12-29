import type { InviteEntrySource } from '@src/shared/analytics/schemas/analytics-event.schema';

import { useIsInviteAvailable } from './use-is-invite-available';
import { useOpenMyInvite } from './use-open-my-invite';

/** 이 자리에서 내 초대 화면을 여는 함수. 초대를 쓸 수 없으면 undefined라 부르는 쪽이 자리를 감춘다 */
export function useInviteEntry(entry: InviteEntrySource): (() => void) | undefined {
  const isInviteAvailable = useIsInviteAvailable();
  const openMyInvite = useOpenMyInvite();

  if (!isInviteAvailable) {
    return undefined;
  }

  return () => openMyInvite(entry);
}
