import { useLogger } from '@src/bootstrap/providers/di-context';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { getPremiumGateAnalyticsFeature } from '@src/features/billing/subscription/utils/subscription-analytics';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { SECOND_MS, SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';
import { toEpochMs } from '@src/shared/date/instant';
import { getErrorMessage } from '@src/shared/errors/to-error';
import { useAndroidBackHandler } from '@src/shared/hooks/use-android-back-handler';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useIsUnmountedRef } from '@src/shared/hooks/use-is-unmounted-ref';
import { useNow } from '@src/shared/hooks/use-now';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  ButtonGroup,
  Flex,
  PauseIcon,
  PlayIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  STACK_CLOSE_ICON,
  StyledSafeAreaView,
  Text,
  useAppToast,
  useConfirmBottomSheet,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import {
  type ComponentProps,
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import Svg, { Path } from 'react-native-svg';
import { match, P } from 'ts-pattern';

import { VOICE_LOG_EVENT } from '../../constants/voice-log-events';
import { VOICE_CLOCK_TICK_MS } from '../../constants/voice.constants';
import { VoiceCapturePolicy, type VoiceCaptureState } from '../../domains/voice-capture.model';
import { useEnsureMicrophonePermission } from '../../hooks/use-ensure-microphone-permission';
import { useOpenSpeechSettings } from '../../hooks/use-open-speech-settings';
import { useReadSpeechContext } from '../../hooks/use-read-speech-context';
import { useRecognitionLanguage } from '../../hooks/use-recognition-language';
import { useVoiceNoteMaxSeconds } from '../../hooks/use-voice-note-max-seconds';
import {
  useVoiceNoteRecording,
  type VoiceNoteRecordingControls,
} from '../../hooks/use-voice-note-recording';
import { voiceNoteRecordParamsSchema } from '../../schemas/voice-note-params.schema';
import { formatMediaTime } from '../../utils/media-time.view-model';
import { findRecordTimeLeft } from '../../utils/record-clock.view-model';
import { getRecorderStep, type RecorderStep } from '../../utils/recorder-step.view-model';
import { getWaveEdgePath, WAVE_EDGE } from '../../utils/wave-edge.geometry';
import { RecognitionLanguageTabs } from '../recognition-language-tabs';
import { SentenceCaptionList } from '../sentence-caption-list';
import { VoiceNoteLaterButton } from '../voice-note-later-button';
import { VoiceNoteOffline } from '../voice-note-offline';
import { VoiceNotePremiumButton } from '../voice-note-premium-button';
import { RecordButton, RecordButtonRow } from './record-button';
import { VoiceNoteMarkControl } from './voice-note-mark-control';
import { VoiceYarn } from './voice-yarn';

/** 처음 안내가 고양이 버튼 위로 나와 자막을 덮는 높이. 영어 세 줄까지 담는다 */
const MARK_HINT_OVERLAP = 72;
/** 이보다 낮은 화면(SE·가로 휴대폰)에서는 자막 자리를 남기려고 시계와 실을 줄인다 */
const SHORT_WINDOW_HEIGHT = 700;
const HERO_SIZE = {
  regular: { clockFontSize: 76, yarnHeight: 100 },
  short: { clockFontSize: 58, yarnHeight: 64 },
} as const;
/** 처음에만 화면을 끄지 말라고 알린다 */
const SCREEN_OFF_HINT_MS = 10 * SECOND_MS;

/** 화면 전체가 녹음이라 이 컴포넌트가 곧 화면이다. 다시 녹음하면 새 녹음으로 처음부터 시작한다 */
export function VoiceNoteRecorder() {
  const [attempt, setAttempt] = useState(0);

  return (
    <VoiceNoteRecorder.Attempt key={attempt} onRetry={() => setAttempt((count) => count + 1)} />
  );
}

/** 녹음을 이어 갈 수 없게 끝난 까닭 */
type RecordDeadEnd = 'empty' | 'no-space';

function VoiceNoteRecorderAttempt({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(['voiceNote', 'common']);
  const isCompact = useWindowSizeClass() === 'compact';
  const accountId = useSuspenseMyAccountId();
  const [locale] = useRecognitionLanguage();
  const [{ draftId: seedDraftId, entry }] = useRouteParams(voiceNoteRecordParamsSchema);
  const maxSeconds = useVoiceNoteMaxSeconds();
  const hasFullAccess = useHasFullAccess();
  const trackLimitReached = useTrackLimitReached();
  const [deadEnd, setDeadEnd] = useState<RecordDeadEnd | null>(null);

  const router = useRouter();
  const goBack = useGoBack({ fallbackHref: '/feed' });
  const [recording, recorder] = useVoiceNoteRecording({
    accountId,
    locale,
    seedDraftId,
    entry,
    maxSeconds,
    onLimitReached: trackLimitReached,
    onFinished: (draftId) =>
      router.replace({ pathname: '/voice-notes/[draftId]', params: { draftId } }),
    onEmpty: () => setDeadEnd('empty'),
    onNoSpace: () => setDeadEnd('no-space'),
  });
  const heroSize = useHeroSize();
  const { state } = recording;
  const step = getRecorderStep(state, {
    limitMs: toLimitMs(maxSeconds),
    isUnsaved: recording.isUnsaved,
  });
  useOnScreenBlur(recorder.interrupt);
  useStartOnOpen({ start: recorder.start, onDenied: goBack });
  const requestClose = useRecordClose({
    state,
    hasText: recording.hasText,
    isUnsaved: recording.isUnsaved,
    discard: recorder.discard,
    finish: recorder.finish,
    goBack,
  });
  // 글자를 받을 때마다 동작 함수가 새로 만들어진다. 헤더 옵션이 그때마다 바뀌면 내비게이터까지 다시 그려져 정체성을 고정한다
  const close = useSingleTap(requestClose);
  const changeLocaleRef = useRef(recorder.changeLocale);
  useLayoutEffect(() => {
    changeLocaleRef.current = recorder.changeLocale;
  });

  const endActions = { onFinish: recorder.finish, onClose: requestClose };

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <RecordLanguageTabs onLocaleChange={(next) => changeLocaleRef.current(next)} />
          ),
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={STACK_CLOSE_ICON}
          accessibilityLabel={t('common:actions.close')}
          onPress={close}
        />
      </Stack.Toolbar>
      {/* 폴드를 접고 펴도 실과 자막이 다시 마운트되지 않게 같은 트리에서 방향만 바꾼다 */}
      <Flex direction={isCompact ? 'column' : 'row'} flex={1}>
        <RecordHero>
          <RecordClock state={state} />
          <VoiceYarn
            level={recording.level}
            isActive={state.status === 'listening'}
            bookmarksMs={recording.bookmarksMs}
            height={heroSize.yarnHeight}
          />
        </RecordHero>
        <RecordPaper>
          <RecordCaptions sentences={recording.sentences} interimText={recording.interimText} />
          {match({ deadEnd, step })
            .with({ deadEnd: 'empty' }, () => (
              <RecordSlip title={t('record.emptyTitle')}>
                <ButtonGroup
                  secondary={
                    <Button variant="tertiary" onPress={goBack} testID="voice-note-empty-leave">
                      {t('record.emptyLeave')}
                    </Button>
                  }
                  primary={
                    <Button onPress={onRetry} testID="voice-note-empty-retry">
                      {t('record.emptyRetry')}
                    </Button>
                  }
                />
              </RecordSlip>
            ))
            .with({ deadEnd: 'no-space' }, () => (
              <RecordSlip
                title={t('record.noSpaceTitle')}
                description={t('record.noSpaceDescription')}
              >
                <ButtonGroup
                  secondary={
                    <Button variant="tertiary" onPress={goBack}>
                      {t('record.noSpaceLater')}
                    </Button>
                  }
                  primary={
                    // 자리를 만든 뒤 돌아와 옛 안내를 보지 않게 이 화면을 목록으로 바꾼다
                    <Button onPress={() => router.replace('/voice-notes')}>
                      {t('record.viewRecordings')}
                    </Button>
                  }
                />
              </RecordSlip>
            ))
            .with({ step: { type: 'listening' } }, ({ step: { canPress } }) => (
              <RecordControls hint={<ListeningHint state={state} />}>
                <RecordButton
                  label={t('record.pause')}
                  Icon={PauseIcon}
                  onPress={recorder.pause}
                  isDisabled={!canPress}
                  testID="voice-note-pause"
                />
                <RecordButton.Finish
                  label={t('record.finish')}
                  onPress={recorder.finish}
                  isDisabled={!canPress}
                  testID="voice-note-finish"
                />
                <VoiceNoteMarkControl
                  markCount={recording.markCount}
                  onPress={recorder.mark}
                  isDisabled={!canPress}
                />
              </RecordControls>
            ))
            .with({ step: { type: 'paused' } }, ({ step: { cause, hasHeard } }) => (
              <RecordControls hint={<PausedHint cause={cause} hasHeard={hasHeard} />}>
                <RecordButton
                  label={t('record.resume')}
                  Icon={PlayIcon}
                  variant="primary"
                  onPress={recorder.resume}
                  testID="voice-note-resume"
                />
                {hasHeard ? (
                  <RecordButton.Finish
                    label={t('record.finish')}
                    onPress={recorder.finish}
                    testID="voice-note-summarize"
                  />
                ) : (
                  <RecordButton.Finish
                    label={t('common:actions.close')}
                    onPress={requestClose}
                    testID="voice-note-stopped-close"
                  />
                )}
                <VoiceNoteMarkControl markCount={recording.markCount} isDisabled />
              </RecordControls>
            ))
            .with({ step: { type: 'limit' } }, ({ step: { hasHeard } }) =>
              hasFullAccess ? (
                <RecordSlip title={t('limit.premium', { minutes: toMinutes(maxSeconds) })}>
                  {hasHeard ? (
                    <ButtonGroup
                      secondary={<VoiceNoteLaterButton />}
                      primary={<EndButton hasHeard {...endActions} />}
                    />
                  ) : (
                    <EndButton hasHeard={false} {...endActions} />
                  )}
                </RecordSlip>
              ) : (
                <RecordSlip
                  title={t('limit.title', { minutes: toMinutes(maxSeconds) })}
                  description={hasHeard ? t('limit.description') : undefined}
                >
                  <ButtonGroup
                    secondary={<EndButton variant="tertiary" hasHeard={hasHeard} {...endActions} />}
                    primary={<VoiceNotePremiumButton />}
                  />
                </RecordSlip>
              ),
            )
            .with({ step: { type: 'storage-full', isSaved: true } }, () => (
              <RecordSlip
                title={t('record.unsavedTitle')}
                description={t('record.pausedDescription.user')}
              >
                <ButtonGroup
                  secondary={<VoiceNoteLaterButton />}
                  primary={<EndButton hasHeard {...endActions} />}
                />
              </RecordSlip>
            ))
            .with({ step: { type: 'storage-full', isSaved: false } }, () => (
              <RecordSlip
                title={t('record.unsavedTitle')}
                description={t('record.unsavedDescription')}
              >
                <ButtonGroup
                  secondary={
                    // 저장하지 못한 글자가 이 화면에만 있어 위에 연다
                    <Button variant="tertiary" onPress={() => router.push('/voice-notes')}>
                      {t('record.viewRecordings')}
                    </Button>
                  }
                  primary={
                    <Button onPress={recorder.saveAgain} testID="voice-note-save-again">
                      {t('record.saveAgain')}
                    </Button>
                  }
                />
              </RecordSlip>
            ))
            .with({ step: { type: 'permission-off' } }, ({ step: { hasHeard } }) => (
              <PermissionOffSlip hasHeard={hasHeard}>
                <EndButton variant="tertiary" hasHeard={hasHeard} {...endActions} />
              </PermissionOffSlip>
            ))
            .with({ step: { type: 'failed' } }, ({ step: { hasHeard, canResume } }) => (
              <RecordSlip
                title={t('record.failedTitle')}
                description={
                  hasHeard ? t('record.failedDescription') : t('record.failedEmptyDescription')
                }
              >
                {canResume ? (
                  <ButtonGroup
                    secondary={<EndButton variant="tertiary" hasHeard={hasHeard} {...endActions} />}
                    primary={
                      <Button onPress={recorder.resume} testID="voice-note-resume">
                        {t('record.resume')}
                      </Button>
                    }
                  />
                ) : (
                  <EndButton hasHeard={hasHeard} {...endActions} />
                )}
              </RecordSlip>
            ))
            .exhaustive()}
        </RecordPaper>
      </Flex>
    </>
  );
}
VoiceNoteRecorder.Attempt = VoiceNoteRecorderAttempt;

/** 녹음 화면의 위쪽 면. 좁은 화면은 아래가 물결이고 넓은 화면은 왼쪽 칸 전체다 */
function RecordHero({ children }: PropsWithChildren) {
  const isCompact = useWindowSizeClass() === 'compact';

  return (
    <Box className={cn(!isCompact && 'flex-1')}>
      <StyledSafeAreaView
        edges={isCompact ? ['left', 'right'] : ['left', 'bottom']}
        className={cn('bg-accent-hero', !isCompact && 'flex-1')}
      >
        <VStack flex={isCompact ? undefined : 1} gap={12} justify="center" className="pt-2 pb-3">
          {children}
        </VStack>
      </StyledSafeAreaView>
      {isCompact && <WaveEdge />}
    </Box>
  );
}

function WaveEdge() {
  const { width } = useAppWindow();
  const color = useResolvedColor('text-accent-hero');

  return (
    <Svg width={width} height={WAVE_EDGE.height}>
      <Path d={getWaveEdgePath(width)} fill={color} />
    </Svg>
  );
}

function RecordPaper({ children }: PropsWithChildren) {
  const isCompact = useWindowSizeClass() === 'compact';

  return (
    <StyledSafeAreaView
      edges={isCompact ? ['left', 'right', 'bottom'] : ['right', 'bottom']}
      className="flex-1"
    >
      <VStack flex={1} gap={12} className="px-4 pt-3 pb-3">
        {children}
      </VStack>
    </StyledSafeAreaView>
  );
}

/** 1초마다 다시 그리는 것은 여기와 아래 안내 한 줄뿐이다 */
function RecordClock({ state }: { state: VoiceCaptureState }) {
  const { t } = useTranslation('voiceNote');
  const { clockFontSize } = useHeroSize();
  const maxSeconds = useVoiceNoteMaxSeconds();
  const elapsedMs = useCaptureElapsedMs(state);
  const elapsed = formatMediaTime(elapsedMs);
  const timeLeft = findRecordTimeLeft(elapsedMs, toLimitMs(maxSeconds));
  const status = match(state)
    .with({ status: 'paused' }, () => t('record.pausedTitle'))
    // 멈춘 까닭은 아래 쪽지가 말하고, 다 들은 뒤에는 더 들을 것처럼 남은 시간을 말하지 않는다
    .with({ status: P.union('failed', 'finalizing', 'captured') }, () => null)
    .otherwise(() =>
      match(timeLeft)
        .with(null, () => null)
        .with({ type: 'remaining' }, ({ remainingMs }) =>
          t('timer.remaining', { time: formatMediaTime(remainingMs) }),
        )
        .with({ type: 'ends-soon' }, ({ seconds }) => t('record.endsSoon', { seconds }))
        .exhaustive(),
    );

  return (
    <VStack
      gap={4}
      align="center"
      accessible
      accessibilityLabel={
        status == null ? t('timer.a11yNoLimit', { elapsed }) : t('timer.a11y', { elapsed, status })
      }
    >
      <Text
        size="display"
        weight="bold"
        color="onSky"
        numberOfLines={1}
        className="tabular-nums"
        style={{ fontSize: clockFontSize, lineHeight: clockFontSize }}
      >
        {elapsed}
      </Text>
      {/* 끝이 없는 요금제는 멈춰야 알약이 생긴다. 자리를 비워 두어 화면이 밀리지 않는다 */}
      <Box className="min-h-8 justify-center">
        {status != null && (
          <Box className="rounded-full bg-background px-3 py-1">
            <Text size="b4" weight="bold" className="tabular-nums">
              {status}
            </Text>
          </Box>
        )}
      </Box>
    </VStack>
  );
}

function useCaptureElapsedMs(state: VoiceCaptureState): number {
  const now = useNow({ tickMs: VOICE_CLOCK_TICK_MS, isEnabled: state.status === 'listening' });

  return VoiceCapturePolicy.getElapsedMs(state, toEpochMs(now));
}

function useHeroSize() {
  const { height } = useAppWindow();

  return height < SHORT_WINDOW_HEIGHT ? HERO_SIZE.short : HERO_SIZE.regular;
}

function RecordCaptions(
  props: Pick<ComponentProps<typeof SentenceCaptionList>, 'sentences' | 'interimText'>,
) {
  const isCompact = useWindowSizeClass() === 'compact';
  const fontScaledSize = useFontScaledSize();
  const [isMarkHintPending] = useMyPendingCoachmark('voice-note-mark');

  return (
    <SentenceCaptionList
      {...props}
      isLive
      // 처음 안내가 조작 줄 위로 떠 자막 맨 아래를 덮는다. 방금 말한 문장이 그 위에 오게 한다
      contentBottomInset={isCompact && isMarkHintPending ? fontScaledSize(MARK_HINT_OVERLAP) : 0}
      className="min-h-24 flex-1"
    />
  );
}

interface RecordControlsProps extends PropsWithChildren {
  hint: ReactNode;
}

/** 버튼 줄과 그 아래 한 줄. 듣다가 멈춰도 같은 자리라 화면이 밀리지 않는다 */
function RecordControls({ hint, children }: RecordControlsProps) {
  return (
    <VStack gap={12} align="center">
      <RecordButtonRow>{children}</RecordButtonRow>
      <Text size="e1" color="muted" align="center">
        {hint}
      </Text>
    </VStack>
  );
}

function ListeningHint({ state }: { state: VoiceCaptureState }) {
  const { t } = useTranslation('voiceNote');
  const elapsedMs = useCaptureElapsedMs(state);

  return elapsedMs < SCREEN_OFF_HINT_MS ? t('record.screenOffHint') : t('record.privacy');
}

function PausedHint({ cause, hasHeard }: Omit<Extract<RecorderStep, { type: 'paused' }>, 'type'>) {
  const { t } = useTranslation('voiceNote');
  const maxSeconds = useVoiceNoteMaxSeconds();

  // 무료 길이에서 멈춘 뒤 구독했다. 다 썼다는 말 대신 더 녹음할 수 있다고 알린다
  if (cause === 'limit') {
    return maxSeconds == null
      ? t('record.pausedDescription.user')
      : t('digest.canResume', { minutes: toMinutes(maxSeconds) });
  }
  return hasHeard
    ? t(`record.pausedDescription.${cause}`)
    : t(`record.pausedEmptyDescription.${cause}`);
}

interface RecordSlipProps extends PropsWithChildren {
  title: string;
  description?: string;
}

/** 버튼 줄 대신 놓는 까닭과 다음 할 일 */
function RecordSlip({ title, description, children }: RecordSlipProps) {
  return (
    <VStack gap={16} className="w-full max-w-120 self-center">
      <VStack gap={4}>
        <Text size="t3" weight="bold" align="center" accessibilityLiveRegion="polite">
          {title}
        </Text>
        {description != null && (
          <Text size="b4" color="muted" align="center">
            {description}
          </Text>
        )}
      </VStack>
      {children}
    </VStack>
  );
}

interface EndButtonProps extends Pick<ComponentProps<typeof Button>, 'variant'> {
  hasHeard: boolean;
  onFinish: () => void;
  onClose: () => void;
}

/** 들은 말이 있으면 정리로 넘기고, 없으면 남기지 않고 닫는다 */
function EndButton({ hasHeard, onFinish, onClose, variant }: EndButtonProps) {
  const { t } = useTranslation(['voiceNote', 'common']);

  return hasHeard ? (
    <Button variant={variant} onPress={onFinish} testID="voice-note-summarize">
      {t('record.finish')}
    </Button>
  ) : (
    <Button variant={variant} onPress={onClose} testID="voice-note-stopped-close">
      {t('common:actions.close')}
    </Button>
  );
}

/** 권한이 꺼져 멈췄다. Mac에서는 설정을 열 수 없어 children(끝내기)만 남는다 */
function PermissionOffSlip({ hasHeard, children }: PropsWithChildren<{ hasHeard: boolean }>) {
  const { t } = useTranslation(['voiceNote', 'common']);
  const speechSettings = useOpenSpeechSettings();
  const guide = speechSettings.canOpen
    ? t('record.permissionOffDescription')
    : t('record.permissionOffDescriptionMac');

  return (
    <RecordSlip
      title={t('record.permissionOffTitle')}
      description={hasHeard ? `${t('record.permissionOffKept')}\n${guide}` : guide}
    >
      {speechSettings.canOpen ? (
        <ButtonGroup
          secondary={children}
          primary={
            <Button onPress={speechSettings.open} testID="voice-note-permission-settings">
              {t('common:permissions.openSettings')}
            </Button>
          }
        />
      ) : (
        children
      )}
    </RecordSlip>
  );
}

/** 헤더는 레이아웃이 미리 그려 받은 뒤에 밀리지 않는다. 시계와 실 자리를 받은 뒤와 같은 높이로 잡는다 */
function VoiceNoteRecorderLoading() {
  const isOnline = useIsOnline();
  const isCompact = useWindowSizeClass() === 'compact';
  const { clockFontSize, yarnHeight } = useHeroSize();

  return match(isOnline)
    .with(true, () => (
      <Flex
        direction={isCompact ? 'column' : 'row'}
        flex={1}
        testID="voice-note-screen-loading"
        accessibilityState={{ busy: true }}
      >
        <RecordHero>
          <VStack gap={4}>
            <Box style={{ height: clockFontSize }} />
            <Box className="min-h-8" />
          </VStack>
          <Box style={{ height: yarnHeight }} />
        </RecordHero>
        <RecordPaper />
      </Flex>
    ))
    .with(false, () => <VoiceNoteOffline className="px-4" />)
    .exhaustive();
}
VoiceNoteRecorder.Loading = VoiceNoteRecorderLoading;

function VoiceNoteRecorderError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} />;
}
VoiceNoteRecorder.Error = VoiceNoteRecorderError;

interface RecordLanguageTabsProps {
  onLocaleChange: (next: SpeechLocale) => Promise<void>;
}

/** 언어마다 필요한 권한이 달라 허용된 뒤에만 바꾼다. 거절하면 듣던 언어로 이어 간다 */
function RecordLanguageTabs({ onLocaleChange }: RecordLanguageTabsProps) {
  const { t } = useTranslation('voiceNote');
  const toast = useAppToast();
  const logger = useLogger();
  const [locale, setLocale] = useRecognitionLanguage();
  const ensureMicrophonePermission = useEnsureMicrophonePermission();

  const handleLocaleChange = async (next: SpeechLocale) => {
    if (await ensureMicrophonePermission('note', next)) {
      await onLocaleChange(next);
      setLocale(next);
    }
  };

  return (
    <RecognitionLanguageTabs
      value={locale}
      onValueChange={(next) => {
        handleLocaleChange(next).catch((error: unknown) => {
          logger.warn(VOICE_LOG_EVENT.RECORD_LANGUAGE_CHANGE_FAILED, {
            error: getErrorMessage(error),
          });
          toast.error(t('record.languageChangeFailed'));
        });
      }}
    />
  );
}

interface UseStartOnOpenOptions {
  start: VoiceNoteRecordingControls['start'];
  /** 마이크·음성 인식을 허락하지 않았다 */
  onDenied: () => void;
}

/** 화면에 들어올 때 한 번만 녹음을 시작한다. 주소로 바로 연 녹음도 여기서 권한을 묻는다. 그 시점의 언어·힌트를 읽는다 */
function useStartOnOpen({ start, onDenied }: UseStartOnOpenOptions) {
  const { t } = useTranslation('voiceNote');
  const toast = useAppToast();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const getSpeechContext = useReadSpeechContext();
  const [locale] = useRecognitionLanguage();
  const ensureMicrophonePermission = useEnsureMicrophonePermission();
  const isUnmountedRef = useIsUnmountedRef();

  const startIfAllowed = async () => {
    const canRecord = await ensureMicrophonePermission('note', locale);
    if (isUnmountedRef.current) {
      return;
    }
    if (!canRecord) {
      onDenied();
      return;
    }
    await start({ startLocale: locale, hintWords: getSpeechContext() });
  };

  const handleOpen = useEffectEvent(() => {
    startIfAllowed().catch((error: unknown) => {
      reportUnexpectedError(error);
      toast.error(t('record.failedTitle'));
    });
  });

  useEffect(() => {
    handleOpen();
  }, []);
}

interface RecordCloseOptions {
  state: VoiceCaptureState;
  hasText: boolean;
  isUnsaved: boolean;
  discard: () => void;
  finish: () => void;
  goBack: () => void;
}

/** 닫기·Android 뒤로 가기. 들은 글자가 있으면 끝낼지 묻고, 실패는 다시 누르면 되니 진단만 남긴다 */
function useRecordClose({
  state,
  hasText,
  isUnsaved,
  discard,
  finish,
  goBack,
}: RecordCloseOptions) {
  const { t } = useTranslation('voiceNote');
  const logger = useLogger();
  const confirmBottomSheet = useConfirmBottomSheet();

  const handleClose = async () => {
    // 저장하지 못한 채 기다리는 중이면 나갈 수 있어야 한다
    if (VoiceCapturePolicy.isWrappingUp(state) && !isUnsaved) {
      return;
    }
    if (!hasText) {
      discard();
      goBack();
      return;
    }
    // 듣기를 시작하기 전이면 끝낼 것이 없다. 넘겨받은 글자는 기기의 초안에 그대로 있다
    if (state.status === 'idle') {
      goBack();
      return;
    }
    const isConfirmed = await confirmBottomSheet.openAsync({
      title: t('record.leaveTitle'),
      description: isUnsaved ? t('record.leaveUnsavedDescription') : t('record.leaveDescription'),
      confirmLabel: t('record.leaveConfirm'),
      confirmVariant: isUnsaved ? 'danger' : 'primary',
      cancelLabel: isUnsaved ? t('record.leaveUnsavedCancel') : t('record.leaveCancel'),
    });
    if (!isConfirmed) {
      return;
    }
    // 저장하지 못한 채 끝내면 정리로 넘길 수 없다. 앞서 저장한 데까지는 초안에 남는다
    if (isUnsaved) {
      goBack();
      return;
    }
    finish();
  };

  const requestClose = () => {
    handleClose().catch((error: unknown) => {
      logger.warn(VOICE_LOG_EVENT.RECORD_ACTION_FAILED, {
        action: 'close',
        error: getErrorMessage(error),
      });
    });
  };

  useAndroidBackHandler({
    onBack: () => {
      requestClose();
      return true;
    },
  });

  return requestClose;
}

function toMinutes(seconds: number | null) {
  return Math.round((seconds ?? 0) / SECONDS_PER_MINUTE);
}

function toLimitMs(maxSeconds: number | null) {
  return maxSeconds == null ? null : maxSeconds * SECOND_MS;
}

function useHasFullAccess() {
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());

  return snapshot != null && EntitlementPolicy.hasFullAccess(snapshot);
}

/** 프리미엄은 넘어갈 요금제가 없어 한도 안내로 세지 않는다 */
function useTrackLimitReached() {
  const { trackEvent } = useTrack();
  const hasFullAccess = useHasFullAccess();

  return () => {
    if (hasFullAccess) {
      return;
    }
    trackEvent('limit_reached_shown', {
      feature: getPremiumGateAnalyticsFeature('VOICE_NOTE'),
      surface: 'voice_note',
      trigger: 'precheck',
    });
  };
}
