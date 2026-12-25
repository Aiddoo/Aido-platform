import { INVITE_QUALIFICATION, INVITE_REWARD_CAPS } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';

import { InvitePolicy } from '../domains/invite.model';
import { useGetInviteQueryOptions } from '../queries/invite.queries';

/** 발자국이 찍히는 조건과 보상 한도. 이 화면에서만 보여 준다 */
export function InviteNotice() {
  const { t } = useTranslation('invite');
  const { data: invite } = useSuspenseQuery(useGetInviteQueryOptions());
  const { minActiveDays, rewardCaps } = invite.rewardProgram;
  const friendSlots = InvitePolicy.getNextFriendSlots(invite);

  return (
    <VStack gap={6} className="px-3">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('myInvite.notice.title')}
      </Text>
      <VStack gap={6} accessibilityRole="list">
        <NoticeLine>
          {t('myInvite.notice.qualification', {
            days: INVITE_QUALIFICATION.EXPIRE_AFTER_DAYS,
            count: minActiveDays,
          })}
        </NoticeLine>
        {friendSlots > 0 && (
          <NoticeLine>{t('myInvite.notice.friendSlots', { count: friendSlots })}</NoticeLine>
        )}
        <NoticeLine>
          {t('myInvite.notice.cap', {
            windowDays: INVITE_REWARD_CAPS.WINDOW_DAYS,
            monthly: rewardCaps.premiumDaysPer30Days,
            total: rewardCaps.premiumDaysTotal,
          })}
        </NoticeLine>
        <NoticeLine>{t('myInvite.notice.subscription')}</NoticeLine>
      </VStack>
    </VStack>
  );
}

function NoticeLine({ children }: { children: string }) {
  return (
    <HStack align="start" gap={8}>
      <Box className="mt-2.25 size-[3px] rounded-full bg-muted" />
      <Text size="b4" color="muted" className="flex-1">
        {children}
      </Text>
    </HStack>
  );
}

function InviteNoticeLoading() {
  return (
    <VStack gap={6} className="px-3" accessibilityState={{ busy: true }}>
      <TextSkeleton size="b4" className="w-16" />
      <TextSkeleton size="b4" className="w-full" />
      <TextSkeleton size="b4" className="w-60" />
      <TextSkeleton size="b4" className="w-64" />
      <TextSkeleton size="b4" className="w-52" />
    </VStack>
  );
}
InviteNotice.Loading = InviteNoticeLoading;
