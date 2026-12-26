import { INVITE_REWARD_CAPS } from '@aido/api/vocabulary';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTranslation } from '@src/shared/i18n';
import { HStack, Spacing, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { match } from 'ts-pattern';

import { InviteRewardProgramPolicy } from '../domains/invite-reward-program.model';
import { InvitePolicy } from '../domains/invite.model';
import { useGetInviteQueryOptions } from '../queries/invite.queries';
import { ThreadedFaces } from './threaded-faces';

const CONTENT_CLASS_NAME = 'px-1 pt-3 pb-3.5';

/** 나와 친구가 초대로 받는 것. 큰 글자는 무엇을, 아래 두 줄은 누가 언제 받는지다 */
export function InviteOffer() {
  const { t } = useTranslation('invite');
  const [{ data: invite }, { data: me }] = useSuspenseQueries({
    queries: [useGetInviteQueryOptions(), useGetMeQueryOptions()],
  });
  const inviteeDays = InviteRewardProgramPolicy.getInviteePremiumDays(invite.rewardProgram);
  const inviterDays = InvitePolicy.isPremiumCapReached(invite)
    ? 0
    : InvitePolicy.getNextPremiumDays(invite);

  return (
    <VStack className={CONTENT_CLASS_NAME}>
      {/* 아직 모르는 친구라 나와 다른 고양이로 그린다 */}
      <ThreadedFaces
        className="self-center"
        myProfileImage={me.profileImage}
        friendProfileImage={me.profileImage === 'black_cat' ? null : 'black_cat'}
      />

      <Spacing size={16} />

      <Text size="t2" weight="bold" align="center" accessibilityRole="header">
        {match({ inviteeDays, inviterDays, isSame: inviteeDays === inviterDays })
          .with({ inviteeDays: 0 }, () => t('myInvite.heroTitle'))
          .with({ inviterDays: 0 }, () => t('myInvite.offer.inviteeOnly', { count: inviteeDays }))
          .with({ isSame: true }, () => t('myInvite.offer.both', { count: inviteeDays }))
          .with({ isSame: false }, () => t('myInvite.offer.each', { inviteeDays, inviterDays }))
          .exhaustive()}
      </Text>

      <Spacing size={20} />

      <OfferLine label={t('myInvite.offer.inviteeLabel')} value={t('myInvite.offer.inviteeWhen')} />
      <OfferLine
        label={t('myInvite.offer.inviterLabel')}
        value={match(InvitePolicy.getProgress(invite))
          .with('total-cap-reached', () =>
            t('myInvite.offer.inviterTotalCapReached', {
              count: invite.rewardProgram.rewardCaps.premiumDaysTotal,
            }),
          )
          .with('monthly-cap-reached', () =>
            t('myInvite.offer.inviterMonthlyCapReached', {
              windowDays: INVITE_REWARD_CAPS.WINDOW_DAYS,
            }),
          )
          .with('not-started', 'in-progress', () =>
            t('myInvite.offer.inviterWhen', { count: invite.rewardProgram.minActiveDays }),
          )
          .exhaustive()}
      />
    </VStack>
  );
}

function OfferLine({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation('invite');

  return (
    <HStack
      justify="between"
      align="baseline"
      gap={16}
      className="border-t border-separator py-3"
      accessible
      accessibilityLabel={t('myInvite.rewardLineLabel', { label, value })}
    >
      <Text size="b2" weight="bold">
        {label}
      </Text>
      <Text size="b3" color="muted" align="right" className="shrink">
        {value}
      </Text>
    </HStack>
  );
}

function InviteOfferLoading() {
  return (
    <VStack className={CONTENT_CLASS_NAME} accessibilityState={{ busy: true }}>
      <ThreadedFaces.Loading className="self-center" />

      <Spacing size={16} />

      <VStack align="center">
        <TextSkeleton size="t2" className="w-32" />
        <TextSkeleton size="t2" className="w-52" />
      </VStack>

      <Spacing size={20} />

      <HStack justify="between" className="border-t border-separator py-3">
        <TextSkeleton size="b2" className="w-10" />
        <TextSkeleton size="b3" className="w-24" />
      </HStack>
      <HStack justify="between" className="border-t border-separator py-3">
        <TextSkeleton size="b2" className="w-6" />
        <TextSkeleton size="b3" className="w-44" />
      </HStack>
    </VStack>
  );
}
InviteOffer.Loading = InviteOfferLoading;
