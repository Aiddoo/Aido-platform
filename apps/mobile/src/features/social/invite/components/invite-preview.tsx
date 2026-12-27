import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { getUserFacingMessage } from '@src/shared/errors';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  Box,
  CheckIcon,
  HStack,
  QueryErrorActions,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Spacing,
  Text,
  TextButton,
  TextHighlighter,
  TextSkeleton,
  VStack,
  FriendIllustration,
  SearchIllustration,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';
import { match } from 'ts-pattern';

import type { InviteCode } from '../domains/invite-code.model';
import { InviteRewardProgramPolicy } from '../domains/invite-reward-program.model';
import { getRedeemFailure } from '../domains/invite.error';
import { useExpectedPremiumDays } from '../hooks/use-expected-premium-days';
import { useInviteParams } from '../hooks/use-invite-params';
import { useGetInvitePreviewQueryOptions } from '../queries/invite.queries';

const CHECK_ICON_SIZE = 18;

/** 초대 카드. 누가 초대했고 수락하면 무엇을 받는지가 먼저다 */
export function InvitePreview() {
  const status = useAuthStatus();
  const [{ inviteCode }] = useInviteParams();

  if (inviteCode == null) {
    return <InvitePreview.Empty />;
  }

  return status === 'authenticated' ? (
    <InvitePreview.Member inviteCode={inviteCode} />
  ) : (
    <InvitePreview.Guest inviteCode={inviteCode} />
  );
}

/** 처음 온 사람은 가입하면 보상을 받는다 */
function InvitePreviewGuest({ inviteCode }: { inviteCode: InviteCode }) {
  const { t } = useTranslation('invite');
  const { data: preview } = useSuspenseQuery(useGetInvitePreviewQueryOptions({ inviteCode }));
  const premiumDays = InviteRewardProgramPolicy.getInviteePremiumDays(preview.rewardProgram);

  return (
    <VStack>
      <Inviter
        inviteCode={inviteCode}
        reward={premiumDays > 0 ? t('card.reward.onSignUp', { count: premiumDays }) : null}
      />
      {premiumDays > 0 && <Benefits inviteCode={inviteCode} />}
      <Code inviteCode={inviteCode} />
    </VStack>
  );
}
InvitePreview.Guest = InvitePreviewGuest;

/** 가입한 지 며칠 안 됐으면 같은 보상을 받고, 그 뒤에는 친구 맺기만 남는다 */
function InvitePreviewMember({ inviteCode }: { inviteCode: InviteCode }) {
  const { t } = useTranslation('invite');
  const premiumDays = useExpectedPremiumDays({ inviteCode });

  return (
    <VStack>
      <Inviter
        inviteCode={inviteCode}
        reward={premiumDays > 0 ? t('card.reward.days', { count: premiumDays }) : null}
      />
      {premiumDays > 0 ? (
        <Benefits inviteCode={inviteCode} />
      ) : (
        <Text size="b3" color="muted" align="center" className="px-4 pt-3">
          {t('card.existingAccountNote')}
        </Text>
      )}
      <Code inviteCode={inviteCode} />
    </VStack>
  );
}
InvitePreview.Member = InvitePreviewMember;

/** 초대한 친구의 얼굴이 카드 윗변에 걸친다 */
function Inviter({ inviteCode, reward }: { inviteCode: InviteCode; reward: string | null }) {
  const { t } = useTranslation('invite');
  const formatUserName = useFormatUserName();
  const { data: preview } = useSuspenseQuery(useGetInvitePreviewQueryOptions({ inviteCode }));
  const name = formatUserName(preview.inviter.name, 'friend');

  return (
    <VStack align="center">
      <Box className="z-10 -mb-11">
        <UserAvatar
          alt={t('card.inviterAvatar', { name })}
          profileImage={preview.inviter.profileImage}
          className="size-22 border-4 border-background"
        />
      </Box>

      <VStack align="center" className="w-full rounded-3xl bg-surface px-5 pt-14 pb-6">
        <Text size="t2" weight="bold" align="center" accessibilityRole="header">
          {t('card.title', { name })}
        </Text>

        {reward != null && (
          <Box className="mt-3.5">
            <TextHighlighter
              text={reward}
              ranges={[{ start: 0, end: reward.length }]}
              className="text-center font-bold text-t3"
            />
            <Text size="t3" weight="bold" align="center">
              {reward}
            </Text>
          </Box>
        )}
      </VStack>
    </VStack>
  );
}

function Benefits({ inviteCode }: { inviteCode: InviteCode }) {
  const { t } = useTranslation('invite');
  const {
    data: { rewardProgram },
  } = useSuspenseQuery(useGetInvitePreviewQueryOptions({ inviteCode }));
  const inviterDays = InviteRewardProgramPolicy.getInviterPremiumDays(rewardProgram);

  return (
    <>
      <Spacing size={12} />

      <VStack className="rounded-3xl bg-surface px-5 py-2.5">
        <BenefitItem label={t('card.reward.ai')} />
        <BenefitItem label={t('card.reward.friends')} />
      </VStack>

      {inviterDays > 0 && (
        <Text size="b4" color="muted" align="center" className="px-4 pt-3">
          {t('card.reward.inviter', {
            activeDays: rewardProgram.minActiveDays,
            count: inviterDays,
          })}
        </Text>
      )}
    </>
  );
}

function BenefitItem({ label }: { label: string }) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(CHECK_ICON_SIZE);

  return (
    <HStack align="center" gap={12} className="min-h-11">
      <CheckIcon width={iconSize} height={iconSize} colorClassName="text-accent" />
      <Text size="b2" weight="semibold" className="flex-1">
        {label}
      </Text>
    </HStack>
  );
}

function Code({ inviteCode }: { inviteCode: InviteCode }) {
  const { t } = useTranslation('invite');

  return (
    <Text
      size="b4"
      weight="semibold"
      color="muted"
      align="center"
      className="pt-6 tabular-nums"
      selectable
    >
      {t('card.code', { code: inviteCode })}
    </Text>
  );
}

/** 처음 온 사람이 가장 많아 가입 보상이 있는 모양으로 자리를 잡는다 */
function InvitePreviewLoading() {
  return (
    <VStack accessibilityState={{ busy: true }}>
      <VStack align="center">
        <Skeleton className="z-10 -mb-11 size-22 rounded-full border-4 border-background" />
        <VStack align="center" className="w-full rounded-3xl bg-surface px-5 pt-14 pb-6">
          <TextSkeleton size="t2" className="w-32" />
          <TextSkeleton size="t2" className="w-52" />
          <Spacing size={14} />
          <TextSkeleton size="t3" className="w-44" />
        </VStack>
      </VStack>

      <Spacing size={12} />

      <VStack className="rounded-3xl bg-surface px-5 py-2.5">
        <HStack align="center" className="min-h-11">
          <TextSkeleton size="b2" className="w-44" />
        </HStack>
        <HStack align="center" className="min-h-11">
          <TextSkeleton size="b2" className="w-48" />
        </HStack>
      </VStack>
    </VStack>
  );
}
InvitePreview.Loading = InvitePreviewLoading;

/** 코드 형식이 틀렸거나 서버에 없는 코드일 때 */
function InvitePreviewEmpty() {
  const { t } = useTranslation('invite');

  return (
    <Result
      icon={<SearchIllustration />}
      title={t('result.notFound.title')}
      description={t('result.notFound.description')}
      testID="invite-result-not-found"
      button={
        <VStack align="center" gap={12}>
          <EnterCodeButton />
          <LeaveInviteButton />
        </VStack>
      }
    />
  );
}
InvitePreview.Empty = InvitePreviewEmpty;

function EnterCodeButton() {
  const { t } = useTranslation('invite');
  const router = useRouter();
  const replace = useSingleTap(router.replace);

  return (
    <Result.Button testID="invite-result-enter-code" onPress={() => replace('/invite')}>
      {t('result.enterCode')}
    </Result.Button>
  );
}

/** 초대를 못 써도 앱은 시작할 수 있다. 카드를 닫고 가서 뒤로 가도 못 쓰는 초대로 돌아오지 않는다 */
function LeaveInviteButton() {
  const { t } = useTranslation('invite');
  const status = useAuthStatus();
  const router = useRouter();
  const dismissTo = useSingleTap(router.dismissTo);
  const leaveToTab = useSingleTap(dismissToTab);

  return status === 'authenticated' ? (
    <TextButton
      testID="invite-result-go-to-todos"
      className="self-center"
      onPress={() => leaveToTab('/feed', { withAnchor: true })}
    >
      {t('result.goToTodos')}
    </TextButton>
  ) : (
    <TextButton
      testID="invite-result-start"
      className="self-center"
      onPress={() => dismissTo('/login')}
    >
      {t('result.startWithoutInvite')}
    </TextButton>
  );
}

function InvitePreviewError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('invite');

  return match(getRedeemFailure(error))
    .with('not_found', () => <InvitePreview.Empty />)
    .with('rotated', () => (
      <Result
        icon={<FriendIllustration />}
        title={t('result.rotated.title')}
        description={t('result.rotated.description')}
        testID="invite-result-rotated"
        button={
          <VStack align="center" gap={12}>
            <EnterCodeButton />
            <LeaveInviteButton />
          </VStack>
        }
      />
    ))
    .with('disabled', () => (
      <Result
        icon={<FriendIllustration />}
        title={t('result.disabled.title')}
        description={t('result.disabled.description')}
        testID="invite-result-disabled"
        button={
          <VStack align="center" gap={12}>
            <QueryErrorActions.Retry onPress={reset} />
            <LeaveInviteButton />
          </VStack>
        }
      />
    ))
    .otherwise(() => (
      <QueryErrorFallback
        title={t('result.loadFailed.title')}
        description={getUserFacingMessage(error)}
        reset={reset}
      />
    ));
}
InvitePreview.Error = InvitePreviewError;
