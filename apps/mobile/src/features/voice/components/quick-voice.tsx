import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { ANIMATION } from '@src/shared/constants/animation';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  HStack,
  MicIcon,
  QueryErrorBoundary,
  QueryErrorFallback,
  Spacing,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatCount } from '@src/shared/utils/number-format';
import { type ComponentProps, type ReactNode, Suspense } from 'react';
import Animated, {
  FadeIn,
  FadeOut,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { match, P } from 'ts-pattern';

import { QUICK_VOICE_BUTTON_HEIGHT } from '../constants/voice.constants';
import { QuickVoicePolicy } from '../domains/quick-voice.model';
import { useListenRequest } from '../hooks/use-listen-request';
import { useListeningPlace } from '../hooks/use-listening-place';
import {
  type QuickVoiceActions,
  type QuickVoiceListening,
  useQuickVoice,
} from '../hooks/use-quick-voice';
import { useResendQuickVoiceAdd } from '../hooks/use-resend-quick-voice-add';
import { findQuickVoiceNote } from '../utils/quick-voice-note.view-model';
import { AddedTodosNotice } from './added-todos-notice';
import { HeardWords } from './heard-words';
import { QuickVoiceBubble } from './quick-voice-bubble';
import { QuickVoiceButton } from './quick-voice-button';
import { QuickVoiceNoteBottomSheet } from './quick-voice-note-bottom-sheet';
import { RecognitionLanguageTabs } from './recognition-language-tabs';
import { TalkingYarn } from './talking-yarn';
import { TangledYarn } from './tangled-yarn';

const TANGLED_YARN_SIZE = 64;
const DOCK_BOTTOM_GAP = 12;
/** 목록의 마지막 줄과 고양이 사이 */
const LIST_END_GAP = 16;
const RETREATED_OPACITY = 0.35;

interface QuickVoiceProps {
  /** 목록이 움직이는 동안이다. 화면을 다시 그리지 않고 고양이만 옅어지게 UI 스레드로 흐른다 */
  isFeedScrolling: SharedValue<boolean>;
  /** 줄을 집어 옮기는 동안이다. 듣고 있었으면 끝낸다 */
  isRowHeld: boolean;
  /** 먼저 뜰 안내가 남았으면 false다 */
  shouldShowHint: boolean;
  /** 쉬는 동안 말풍선 자리에 보일 알림 하나. 알릴 것이 있을 때만 스스로 `QuickVoiceBubble`을 그린다 */
  restingNotice?: ReactNode;
}

/** 내 할 일 화면의 고양이. 누르고 말하면 할 일이 된다. 듣는 동안은 말풍선이, 고를 것이 있으면 쪽지가 이어 간다 */
export function QuickVoice({
  isFeedScrolling,
  isRowHeld,
  shouldShowHint,
  restingNotice,
}: QuickVoiceProps) {
  const { t } = useTranslation('voice');
  const place = useListeningPlace({ isRowHeld });
  const [listening, voice] = useQuickVoice({ place });
  const { state, locale } = listening;
  const isMicOpen = QuickVoicePolicy.isMicOpen(state);
  const isResting = QuickVoicePolicy.isResting(state);
  const hasNote = findQuickVoiceNote(state) != null;

  useResendQuickVoiceAdd();
  useListenRequest({ isHere: place.isHere, onListen: voice.listenAgain });

  return (
    <>
      {!place.isCovered && !hasNote && (
        <QuickVoice.Dock
          isFeedScrolling={isFeedScrolling}
          isRowHeld={isRowHeld}
          canRetreat={isResting}
        >
          <Box className="w-full max-w-md self-end" pointerEvents="box-none">
            {isResting ? restingNotice : <QuickVoice.Speech {...listening} voice={voice} />}
          </Box>
          <HStack gap={8} align="end" justify="end" pointerEvents="box-none">
            {isMicOpen && (
              <HStack gap={8} justify="end" wrap="wrap" className="shrink pb-2">
                <QuickVoice.PillButton onPress={voice.typeInstead}>
                  {t('actions.typeInstead')}
                </QuickVoice.PillButton>
                <QuickVoice.PillButton onPress={voice.stop}>
                  {t('actions.stop')}
                </QuickVoice.PillButton>
              </HStack>
            )}
            <Box>
              <QuickVoiceButton
                action={QuickVoicePolicy.getAvailableAction(state)}
                onPress={voice.tap}
                onLongPress={voice.startVoiceNote}
              />
              <CoachmarkPopover
                kind="quick-voice"
                Icon={MicIcon}
                title={t('coach.title')}
                description={t('coach.description')}
                placement="top"
                align="end"
                isPassThrough
                isEnabled={isResting}
                isDismissed={isMicOpen}
                shouldAutoOpen={shouldShowHint}
              />
            </Box>
          </HStack>
        </QuickVoice.Dock>
      )}

      {place.isCovered && state.status === 'added' && (
        <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
          <Suspense fallback={null}>
            <AddedTodosNotice.Toast value={state} onUndo={voice.undo} />
          </Suspense>
        </QueryErrorBoundary>
      )}

      <QuickVoiceNoteBottomSheet state={state} locale={locale} voice={voice} />
    </>
  );
}

interface QuickVoiceSpeechProps extends QuickVoiceListening {
  voice: QuickVoiceActions;
}

/** 말하는 동안과 그 결과를 알리는 말풍선. 쪽지로 이어지는 상태에서는 아무것도 그리지 않는다 */
function QuickVoiceSpeech({
  state,
  store,
  level,
  isQuiet,
  locale,
  usesAi,
  voice,
}: QuickVoiceSpeechProps) {
  const { t } = useTranslation('voice');
  const bubble = match(state)
    .returnType<ReactNode>()
    .with({ status: P.union('opening', 'listening', 'closing') }, () => (
      <>
        <HeardWords store={store} />
        <TalkingYarn level={level} isQuiet={isQuiet} />
        {usesAi && <QuickVoice.CreditLine />}
        <HStack gap={12} align="center" justify="between" wrap="wrap">
          <RecognitionLanguageTabs value={locale} onValueChange={voice.changeLocale} />
          <TextButton size="sm" variant="arrow" onPress={voice.startVoiceNote}>
            {t('actions.recordLong')}
          </TextButton>
        </HStack>
      </>
    ))
    .with({ status: 'reading' }, { status: 'adding', adding: { origin: 'spoken' } }, ({ text }) => (
      <HeardWords.Lines>{text}</HeardWords.Lines>
    ))
    .with({ status: 'adding' }, () => (
      <Text size="b2" weight="semibold">
        {t('progress.adding')}
      </Text>
    ))
    .with({ status: 'splitting' }, () => (
      <HStack gap={12} align="center">
        <TangledYarn size={TANGLED_YARN_SIZE} />
        <VStack flex={1} gap={8} align="start">
          <QuickVoiceBubble.Message>{t('progress.splitting')}</QuickVoiceBubble.Message>
          <TextButton size="sm" onPress={voice.typeInstead}>
            {t('actions.cancelSplit')}
          </TextButton>
        </VStack>
      </HStack>
    ))
    .with({ status: 'added' }, (added) => (
      <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
        <Suspense fallback={null}>
          <AddedTodosNotice value={added} onUndo={voice.undo} />
        </Suspense>
      </QueryErrorBoundary>
    ))
    .with({ status: 'reopenable' }, ({ cause }) => (
      <HStack gap={12} align="center">
        <QuickVoiceBubble.Message className="flex-1">
          {t(`reopenable.${cause}`)}
        </QuickVoiceBubble.Message>
        <QuickVoiceBubble.Action onPress={voice.reopen}>
          {t('actions.reopen')}
        </QuickVoiceBubble.Action>
      </HStack>
    ))
    .otherwise(() => null);

  return bubble != null && <QuickVoiceBubble>{bubble}</QuickVoiceBubble>;
}
QuickVoice.Speech = QuickVoiceSpeech;

interface QuickVoiceDockProps extends Pick<QuickVoiceProps, 'isFeedScrolling' | 'isRowHeld'> {
  /** 쉬는 중이라 물러나도 된다. 듣거나 알리는 동안은 그대로 보인다 */
  canRetreat: boolean;
  children: ReactNode;
}

/** 목록 위 오른쪽 아래의 자리. 목록을 움직이는 동안은 옅어지고 눌리지 않아 줄을 가리지 않는다 */
function QuickVoiceDock({ isFeedScrolling, isRowHeld, canRetreat, children }: QuickVoiceDockProps) {
  const insets = useSafeAreaInsets();
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(
      canRetreat && (isRowHeld || isFeedScrolling.get()) ? RETREATED_OPACITY : 1,
      { duration: ANIMATION.durationMs.fast },
    ),
  }));
  const animatedProps = useAnimatedProps(() => ({
    pointerEvents:
      canRetreat && (isRowHeld || isFeedScrolling.get())
        ? ('none' as const)
        : ('box-none' as const),
  }));

  return (
    <Animated.View
      entering={FadeIn.duration(ANIMATION.durationMs.fast)}
      exiting={FadeOut.duration(ANIMATION.durationMs.fast)}
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0"
    >
      <Animated.View animatedProps={animatedProps} style={style}>
        <VStack
          gap={14}
          pointerEvents="box-none"
          style={{
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
            paddingBottom: insets.bottom + DOCK_BOTTOM_GAP,
          }}
        >
          {children}
        </VStack>
      </Animated.View>
    </Animated.View>
  );
}
QuickVoice.Dock = QuickVoiceDock;

/** 할 일 위에 떠 있는 작은 알약 버튼 */
function QuickVoicePillButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="tertiary"
      size="md"
      className={cn('rounded-full border border-separator bg-overlay shadow-floating', className)}
      {...props}
    />
  );
}
QuickVoice.PillButton = QuickVoicePillButton;

/** 목록 끝에 두면 마지막 줄의 ⋯가 고양이에 가리지 않는다 */
function QuickVoiceSpacing() {
  return <Spacing size={QUICK_VOICE_BUTTON_HEIGHT + DOCK_BOTTOM_GAP + LIST_END_GAP} />;
}
QuickVoice.Spacing = QuickVoiceSpacing;

/** 말하면 AI를 한 번 쓴다는 것과 남은 횟수. 무제한이거나 다 썼거나 모르면 적지 않는다 */
function QuickVoiceCreditLine() {
  const { t } = useTranslation('voice');
  const { intlLocale } = useLocaleContext();
  const { status } = useQuotaStatus('AI_PARSE');

  if (status.type !== 'remaining') {
    return null;
  }
  return (
    <Text size="b4" color="muted">
      {t('credit.use', { amount: formatCount(status.count, intlLocale) })}
    </Text>
  );
}
QuickVoice.CreditLine = QuickVoiceCreditLine;
