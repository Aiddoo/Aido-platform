import { PremiumAccessPolicy } from '@src/features/identity/user/domains/premium-access.model';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { ANIMATION } from '@src/shared/constants/animation';
import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Spacing,
  Text,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { InviteRedemptionPolicy } from '../domains/invite-redemption.model';
import type { RedemptionResult } from '../domains/invite-redemption.model';
import { ThreadedFaces } from './threaded-faces';

/** 화면이 다 올라온 뒤 이어진 두 얼굴이 한 번 튀어나온다 */
const FACES_ENTERING = ZoomIn.delay(ANIMATION.delayMs.long).springify().damping(14).stiffness(180);

interface InviteWelcomeProps {
  redemption: RedemptionResult;
}

/** 수락하고 난 뒤 달라진 것. 친구가 됐는지, 무엇을 받았는지 */
export function InviteWelcome({ redemption }: InviteWelcomeProps) {
  const { t } = useTranslation('invite');
  const formatUserName = useFormatUserName();
  const effectLevel = useEffectLevel();
  const { data: me } = useSuspenseQuery(useGetMeQueryOptions());
  const name = formatUserName(redemption.inviter.name, 'friend');
  const isRequested = InviteRedemptionPolicy.isFriendRequestOnly(redemption);

  return (
    <VStack align="center" className="rounded-3xl bg-surface px-5 pt-6 pb-5">
      <Animated.View entering={effectLevel === 'still' ? undefined : FACES_ENTERING}>
        <ThreadedFaces
          myProfileImage={me.profileImage}
          friendProfileImage={redemption.inviter.profileImage}
        />
      </Animated.View>

      <Spacing size={16} />

      {/* 친구 요청만 보냈으면 "친구가 됐다"고 말하지 않는다 */}
      <Text size="t2" weight="bold" align="center" accessibilityRole="header">
        {isRequested ? t('welcome.requestedTitle', { name }) : t('welcome.friendsTitle', { name })}
      </Text>

      {isRequested && (
        <>
          <Spacing size={4} />
          <Text size="b2" color="muted" align="center">
            {t('welcome.requestedDescription')}
          </Text>
        </>
      )}

      {match(InviteRedemptionPolicy.findMissingRewardReason(redemption))
        .with(null, () => <GrantedReward redemption={redemption} />)
        .with('already-claimed', () => (
          <MissingReward>
            {isRequested
              ? t('welcome.missingReward.requestedAlreadyClaimed')
              : t('welcome.missingReward.alreadyClaimed')}
          </MissingReward>
        ))
        .with('existing-account', () => (
          <MissingReward>
            {isRequested
              ? t('welcome.missingReward.requestedExistingAccount')
              : t('welcome.missingReward.existingAccount')}
          </MissingReward>
        ))
        .exhaustive()}
    </VStack>
  );
}

const REWARD_CLASS_NAME = 'mt-5 self-stretch border-t border-separator pt-4';

function GrantedReward({ redemption }: InviteWelcomeProps) {
  const { t } = useTranslation('invite');
  // 수락 mutation이 내 정보를 다시 받은 뒤 열리므로 보상이 이어 붙은 결과를 읽는다
  const { data: me } = useSuspenseQuery(useGetMeQueryOptions());
  const premiumDays = InviteRedemptionPolicy.getGrantedPremiumDays(redemption);

  if (premiumDays === 0) {
    return null;
  }

  // 바로 시작하지 않을 때만 언제부터인지 알린다
  const startsLater = match(PremiumAccessPolicy.getInviteRewardStart(me.premiumAccess))
    .with('now', () => null)
    .with('after-subscription', () => t('welcome.rewardAfterSubscription'))
    .with('after-current-reward', () => t('welcome.rewardAfterCurrentReward'))
    .exhaustive();

  return (
    <VStack gap={2} className={REWARD_CLASS_NAME}>
      <Text size="t3" weight="bold" color="accent" align="center">
        {t('welcome.rewardTitle', { count: premiumDays })}
      </Text>
      {startsLater != null && (
        <Text size="b4" color="muted" align="center">
          {startsLater}
        </Text>
      )}
    </VStack>
  );
}

function MissingReward({ children }: { children: string }) {
  return (
    <Box className={REWARD_CLASS_NAME}>
      <Text size="b3" color="muted" align="center">
        {children}
      </Text>
    </Box>
  );
}

function InviteWelcomeError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} placement="inline" />;
}
InviteWelcome.Error = InviteWelcomeError;
