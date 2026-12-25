import { INVITE_QUALIFICATION } from '@aido/api/vocabulary';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { Button, HStack, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';

import { useFriendLimit } from '../hooks/use-friend-limit';

interface FriendLimitNoticeProps extends Omit<ComponentProps<typeof VStack>, 'children'> {
  /** 초대로 자리를 늘리는 길. 초대를 쓸 수 없으면 없다 */
  onInvite?: () => void;
}

/** 친구 자리가 다 찼을 때만 보이는 안내. 막힌 뒤에 알지 않게 더하기 전에 늘리는 길을 보인다 */
export function FriendLimitNotice({ onInvite, className, ...props }: FriendLimitNoticeProps) {
  const { t } = useTranslation(['friend', 'invite', 'subscription']);
  const router = useRouter();
  const push = useSingleTap(router.push);
  const { limit, isReached } = useFriendLimit();

  if (!isReached) {
    return null;
  }

  return (
    <VStack className={cn('px-4.5 py-3.5', className)} {...props}>
      <Text size="b1" weight="bold">
        {t('friend:limit.title', { count: limit ?? 0 })}
      </Text>
      {onInvite != null && (
        <Text size="b3" color="muted" textBreakStrategy="highQuality">
          {t('friend:limit.description', { activeDays: INVITE_QUALIFICATION.MIN_ACTIVE_DAYS })}
        </Text>
      )}
      <HStack gap={8} className="flex-wrap pt-3">
        {onInvite != null && (
          <Button size="md" onPress={onInvite}>
            {t('invite:entry.inviteFriends')}
          </Button>
        )}
        <Button
          size="md"
          variant="tertiary"
          onPress={() => push({ pathname: '/paywall', params: { feature: 'FRIEND' } })}
        >
          {t('subscription:upsell.viewPremium')}
        </Button>
      </HStack>
    </VStack>
  );
}
