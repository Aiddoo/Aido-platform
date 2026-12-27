import { INVITE_QUALIFICATION } from '@aido/api/vocabulary';
import { useHaptics } from '@src/bootstrap/providers/di-context';
import { isLimitedFeatureError } from '@src/features/billing/subscription/domains/entitlement.error';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { getCachedEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import { useTranslation } from '@src/shared/i18n';
import { useQueryClient } from '@tanstack/react-query';

import { findFriendLimit, getFriendLimit } from '../domains/friend.error';

/** 친구 요청이 한도(FOLLOW_0909)에 막혔으면 한도 안내를 띄운다. 초대를 쓸 수 있으면 자리를 늘리는 길도 붙인다 */
export function useFriendLimitPrompt() {
  const { t } = useTranslation('invite');
  const haptics = useHaptics();
  const queryClient = useQueryClient();
  const gate = useEntitlementGate('FRIEND', { surface: 'friend_request' });
  const openInvite = useInviteEntry('friend_limit_dialog');

  return (error: unknown) => {
    if (!isLimitedFeatureError(error)) {
      return;
    }
    haptics.notify('error');
    const snapshot = getCachedEntitlements(queryClient);
    const knownLimit = snapshot == null ? null : EntitlementPolicy.findLimit(snapshot, 'FRIEND');
    gate.promptIfBlockedError(
      error,
      openInvite == null
        ? {}
        : {
            description: t('entry.friendLimitDescription', {
              limit: getFriendLimit({ serverLimit: findFriendLimit(error), knownLimit }),
              activeDays: INVITE_QUALIFICATION.MIN_ACTIVE_DAYS,
            }),
            alternativeAction: {
              label: t('entry.growFriendLimit'),
              onPress: openInvite,
            },
          },
    );
  };
}
