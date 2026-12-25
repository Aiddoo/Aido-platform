import { INVITE_REWARD_CAPS } from '@aido/api/vocabulary';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { HStack, Spacing, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { match } from 'ts-pattern';

import { InviteRewardProgramPolicy } from '../domains/invite-reward-program.model';
import { InvitePolicy } from '../domains/invite.model';
import { useGetInviteQueryOptions } from '../queries/invite.queries';

/** 두 얼굴을 잇는 실. 얼굴은 양 끝에 놓인다 */
const THREAD = {
  width: 248,
  height: 76,
  lineWidth: 5,
  d: 'M60 44C84 60 104 58 118 44C130 31 126 18 117 20C106 23 110 45 128 49C146 53 162 32 190 40',
} as const;
/** 실의 밝은 결 */
const THREAD_GRAIN = { lineWidth: 2.5, dashes: '1.7 2.5', opacity: 0.5 } as const;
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
      <ThreadedFaces mine={me.profileImage} />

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

/** 실 한 가닥으로 이어진 나와 친구. 친구는 나와 다른 고양이로 그린다 */
function ThreadedFaces({ mine }: { mine: string | null }) {
  const threadColor = useResolvedColor('text-accent');
  const grainColor = useResolvedColor('text-accent-foreground');

  return (
    <HStack
      justify="between"
      className="self-center"
      style={{ width: THREAD.width, height: THREAD.height }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={THREAD.width} height={THREAD.height} style={StyleSheet.absoluteFill}>
        <Path d={THREAD.d} fill="none" stroke={threadColor} strokeWidth={THREAD.lineWidth} />
        <Path
          d={THREAD.d}
          fill="none"
          stroke={grainColor}
          strokeWidth={THREAD_GRAIN.lineWidth}
          strokeDasharray={THREAD_GRAIN.dashes}
          strokeOpacity={THREAD_GRAIN.opacity}
        />
      </Svg>
      <UserAvatar alt="" className="size-19" profileImage={mine} />
      <UserAvatar
        alt=""
        className="size-19"
        profileImage={mine === 'black_cat' ? null : 'black_cat'}
      />
    </HStack>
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
      <HStack justify="between" className="self-center" style={{ width: THREAD.width }}>
        <Skeleton className="size-19 rounded-full" />
        <Skeleton className="size-19 rounded-full" />
      </HStack>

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
