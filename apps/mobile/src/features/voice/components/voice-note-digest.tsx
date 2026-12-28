import {
  FeatureQuotaPolicy,
  type QuotaStatus,
} from '@src/features/billing/subscription/domains/feature-quota.model';
import {
  selectVoiceDigestAccess,
  useGetEntitlementsQueryOptions,
} from '@src/features/billing/subscription/queries/entitlement.queries';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { AiIcon, Button, ButtonGroup, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { match } from 'ts-pattern';

import {
  type DigestStopReason,
  type VoiceNote,
  VoiceNotePolicy,
} from '../domains/voice-note.model';
import { useCurrentVoiceNote } from '../hooks/use-current-voice-note';
import { useCurrentVoiceNotePlayer } from '../hooks/use-current-voice-note-player';
import { useVoiceNoteDigest } from '../hooks/use-voice-note-digest';
import { useVoiceNoteDraftId } from '../hooks/use-voice-note-params';
import { getHeardDuration } from '../utils/heard-duration.view-model';
import { SentenceCaptionList } from './sentence-caption-list';
import { VoiceNoteLaterButton } from './voice-note-later-button';
import { VoiceNotePremiumButton } from './voice-note-premium-button';
import { VoiceNotePlayerBar } from './voice-note-result/voice-note-player-bar';
import { VoiceNoteTitle } from './voice-note-title';
import { VoiceNoteToolbar } from './voice-note-toolbar';

/** 정리하기 전의 녹음. 얼마나 들었고 무엇이 줄어드는지 듣고 고른다. 정리하다 멈췄으면 까닭이 제목 자리에 온다 */
export function VoiceNoteDigest() {
  const { t } = useTranslation(['voiceNote', 'subscription']);
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const accountId = useSuspenseMyAccountId();
  const [draftId] = useVoiceNoteDraftId();
  const note = useCurrentVoiceNote(accountId);
  const { digest, isUnsaved } = useVoiceNoteDigest({ accountId, draftId });
  const { player, sound } = useCurrentVoiceNotePlayer(accountId);
  const allowance = useDigestAllowance();
  const choice = getDigestChoice(note, { isUnsaved, allowance });
  const openRecordings = useNavigationTap(() => router.navigate('/voice-notes'));
  const continueRecording = useNavigationTap(() =>
    router.replace({ pathname: '/voice-notes/record', params: { draftId } }),
  );

  return (
    <VStack flex={1} gap={16} className="pb-3">
      <Stack.Screen options={{ title: '' }} />
      <VoiceNoteToolbar />
      {match(choice)
        .with('free-up', () => <DigestFailure reason="storage-full" />)
        .with('too-long', () => <DigestFailure reason="too-long" />)
        .with('retry', () => (
          <DigestFailure reason={note.digestRequest?.failure ?? 'no-answer'}>
            {allowance.status.type !== 'untracked' &&
              note.digestRequest?.isFreeOfCharge === true &&
              t('subscription:gate.notCharged')}
          </DigestFailure>
        ))
        .with('continue', 'used-up', 'start', () => <HeardDuration durationMs={note.durationMs} />)
        .exhaustive()}
      <VoiceNoteTitle.Meta align="center" />
      <VoiceNotePlayerBar player={player} sound={sound} />
      <SentenceCaptionList sentences={note.sentences} className="min-h-24 flex-1" />
      {match(choice)
        .with('free-up', () => (
          <ButtonGroup
            secondary={<VoiceNoteLaterButton />}
            primary={<Button onPress={openRecordings}>{t('digest.viewRecordings')}</Button>}
          />
        ))
        .with('too-long', () => (
          <ButtonGroup secondary={<VoiceNoteLaterButton />} primary={<VoiceNotePremiumButton />} />
        ))
        .with('retry', () => (
          <ButtonGroup
            secondary={<VoiceNoteLaterButton />}
            primary={
              <Button onPress={digest} testID="voice-note-digest">
                {t('digest.retry')}
              </Button>
            }
          />
        ))
        .with('continue', () => (
          <VStack gap={12}>
            <ContinueHint maxSeconds={allowance.access?.maxSeconds ?? null} />
            <ButtonGroup
              secondary={
                <Button variant="tertiary" onPress={digest} testID="voice-note-digest">
                  <AiIcon
                    width={fontScaledSize(20)}
                    height={fontScaledSize(20)}
                    colorClassName="text-foreground"
                  />
                  <Button.Label>{t('digest.action')}</Button.Label>
                </Button>
              }
              primary={
                <Button onPress={continueRecording} testID="voice-note-continue">
                  {t('digest.resume')}
                </Button>
              }
            />
          </VStack>
        ))
        .with('used-up', () => (
          <VStack gap={12}>
            <DigestCost allowance={allowance} />
            <ButtonGroup
              secondary={<VoiceNoteLaterButton />}
              primary={<VoiceNotePremiumButton />}
            />
          </VStack>
        ))
        .with('start', () => (
          <VStack gap={12}>
            <DigestCost allowance={allowance} />
            <ButtonGroup
              secondary={<VoiceNoteLaterButton />}
              primary={
                <Button onPress={digest} testID="voice-note-digest">
                  <AiIcon
                    width={fontScaledSize(20)}
                    height={fontScaledSize(20)}
                    colorClassName="text-accent-foreground"
                  />
                  <Button.Label>{t('digest.action')}</Button.Label>
                </Button>
              }
            />
          </VStack>
        ))
        .exhaustive()}
    </VStack>
  );
}

/** `too-long`은 보내기 전에도 고른다. `free-up`은 키를 남길 자리가 없어 보내지 않았다. `continue`는 무료 길이에서 끝난 녹음을 두고 구독했다 */
type DigestChoice = 'free-up' | 'too-long' | 'retry' | 'continue' | 'used-up' | 'start';

interface DigestAllowance {
  access: ReturnType<typeof selectVoiceDigestAccess> | undefined;
  isPending: boolean;
  status: QuotaStatus;
  limit: number | null;
  resetsAt: Instant | null;
}

function useDigestAllowance(): DigestAllowance {
  const { data: access, isPending } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectVoiceDigestAccess,
  });
  const now = useMinuteNow();
  const quota = access?.quota;
  const status: QuotaStatus =
    quota == null ? { type: 'untracked' } : FeatureQuotaPolicy.getStatus(quota, now);

  return {
    access,
    isPending,
    status,
    limit: quota?.limit ?? null,
    resetsAt: quota == null ? null : FeatureQuotaPolicy.findUpcomingResetAt(quota, now),
  };
}

function getDigestChoice(
  note: VoiceNote,
  { isUnsaved, allowance }: { isUnsaved: boolean; allowance: DigestAllowance },
): DigestChoice {
  const { access, status } = allowance;
  const hasFullAccess = access?.hasFullAccess === true;

  if (isUnsaved) {
    return 'free-up';
  }
  if (VoiceNotePolicy.getStatus(note) === 'digest-failed') {
    // 지금 요금제로는 다시 보내도 같은 답이다. 그 사이 구독했으면 다시 정리할 수 있다
    return note.digestRequest?.failure === 'too-long' && !hasFullAccess ? 'too-long' : 'retry';
  }
  if (access == null) {
    return 'start';
  }
  const { maxSeconds, freeMaxSeconds } = access;
  if (!hasFullAccess && VoiceNotePolicy.isTooLongToDigest(note, maxSeconds)) {
    return 'too-long';
  }
  const canContinueRecording = VoiceNotePolicy.canContinuePastFreeLimit(note, {
    freeMaxSeconds,
    maxSeconds,
  });
  if (canContinueRecording) {
    return 'continue';
  }
  return status.type === 'used-up' && access.canUpgrade ? 'used-up' : 'start';
}

function HeardDuration({ durationMs }: { durationMs: number }) {
  const { t } = useTranslation('voiceNote');

  return (
    <Text size="t3" weight="bold" align="center" accessibilityRole="header">
      {match(getHeardDuration(durationMs))
        .with({ unit: 'seconds' }, ({ seconds }) => t('digest.heard.seconds', { seconds }))
        .with({ unit: 'minutes' }, ({ minutes }) => t('digest.heard.minutes', { minutes }))
        .with({ unit: 'minutesSeconds' }, ({ minutes, seconds }) =>
          t('digest.heard.minutesSeconds', { minutes, seconds }),
        )
        .exhaustive()}
    </Text>
  );
}

interface DigestFailureProps extends PropsWithChildren {
  reason: DigestStopReason | 'storage-full';
}

/** 멈춘 까닭. 덧붙일 한 줄이 있으면 children으로 받는다 */
function DigestFailure({ reason, children }: DigestFailureProps) {
  const { t } = useTranslation('voiceNote');
  const message = match(reason)
    .with('too-long', 'rate-limited', 'storage-full', (known) => known)
    .with('ai', 'no-answer', 'quota', 'consent', () => 'ai' as const)
    .exhaustive();

  return (
    <VStack gap={4} align="center" testID="voice-note-digest-failure">
      <Text size="t3" weight="bold" align="center" accessibilityLiveRegion="polite">
        {t(`digest.failure.${message}.title`)}
      </Text>
      <Text size="b4" color="muted" align="center">
        {t(`digest.failure.${message}.description`)}
      </Text>
      {children != null && children !== false && (
        <Text size="b4" color="muted" align="center">
          {children}
        </Text>
      )}
    </VStack>
  );
}

/** 확인 창 없이 횟수를 쓰므로 누르기 전에 알린다. 프리미엄·관리자는 숨기고, 읽는 동안 자리를 잡아 밀리지 않게 한다 */
function DigestCost({ allowance }: { allowance: DigestAllowance }) {
  const { t } = useTranslation('voiceNote');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const { access, isPending, status, limit, resetsAt } = allowance;

  if (access == null) {
    return isPending && <TextSkeleton size="b4" className="mx-auto w-40" />;
  }
  const cost = match(status)
    .with({ type: 'untracked' }, () => null)
    .with({ type: 'remaining' }, ({ count }) =>
      t('digest.cost', { amount: formatCount(count, dateFormatContext.locale) }),
    )
    .with({ type: 'used-up' }, () =>
      limit == null || resetsAt == null
        ? t('digest.usedUpNoDate')
        : t('digest.usedUp', {
            limit: formatCount(limit, dateFormatContext.locale),
            date: formatYearAwareDateLabel(resetsAt, todayKey, dateFormatContext),
          }),
    )
    .exhaustive();

  return (
    cost != null && (
      <Text size="b4" color="muted" align="center" testID="voice-note-digest-cost">
        {cost}
      </Text>
    )
  );
}

function ContinueHint({ maxSeconds }: { maxSeconds: number | null }) {
  const { t } = useTranslation('voiceNote');

  return (
    maxSeconds != null && (
      <Text size="b4" color="muted" align="center">
        {t('digest.canResume', { minutes: Math.round(maxSeconds / SECONDS_PER_MINUTE) })}
      </Text>
    )
  );
}
