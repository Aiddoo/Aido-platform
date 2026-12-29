import { INVITE_QUALIFICATION } from '@aido/api/vocabulary';
import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import type { InviteEntrySource } from '@src/shared/analytics/schemas/analytics-event.schema';
import { useTranslation } from '@src/shared/i18n';
import { Button, HStack, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

import { useFriendLimit } from '../hooks/use-friend-limit';

interface FriendLimitNoticeProps extends Omit<ComponentProps<typeof VStack>, 'children'> {
  /** 이 안내가 놓인 곳. 여기서 초대로 들어가면 그 곳을 남긴다 */
  inviteEntry: InviteEntrySource;
}

/** 친구 자리가 다 찼을 때만 보이는 안내. 막힌 뒤에 알지 않게 더하기 전에 늘리는 길을 보인다 */
export function FriendLimitNotice({ inviteEntry, className, ...props }: FriendLimitNoticeProps) {
  const { t } = useTranslation(['friend', 'invite']);
  const { limit, isReached } = useFriendLimit();
  const openInvite = useInviteEntry(inviteEntry);

  if (!isReached) {
    return null;
  }

  return (
    <VStack className={cn('px-4.5 py-3.5', className)} {...props}>
      <Text size="b1" weight="bold">
        {t('friend:limit.title', { count: limit ?? 0 })}
      </Text>
      {openInvite != null && (
        <Text size="b3" color="muted" textBreakStrategy="highQuality">
          {t('friend:limit.description', { activeDays: INVITE_QUALIFICATION.MIN_ACTIVE_DAYS })}
        </Text>
      )}
      <HStack gap={8} className="flex-wrap pt-3">
        {openInvite != null && (
          <Button size="md" onPress={openInvite}>
            {t('invite:entry.inviteFriends')}
          </Button>
        )}
        <ViewPremiumButton />
      </HStack>
    </VStack>
  );
}

/** 그려질 때 안내 노출을 세므로 자리가 찼을 때만 붙는 곳에 둔다 */
function ViewPremiumButton() {
  const { t } = useTranslation('subscription');
  const openPaywall = useInlinePremiumGate('FRIEND', { surface: 'friend_request' });

  return (
    <Button size="md" variant="tertiary" onPress={openPaywall}>
      {t('upsell.viewPremium')}
    </Button>
  );
}
