import { TODO_SERIES_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { AiConsentPrompt } from '@src/features/identity/consent/components/ai-consent-prompt';
import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { ANIMATION } from '@src/shared/constants/animation';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useTranslation } from '@src/shared/i18n';
import {
  BottomSheet,
  Box,
  Button,
  ButtonGroup,
  HStack,
  QueryErrorBoundary,
  QueryErrorFallback,
  Spacing,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { type ComponentProps, type ReactNode, Suspense, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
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
import { createQuickVoiceDraft, QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import { QuickVoicePolicy } from '../domains/quick-voice.model';
import { useListenRequest } from '../hooks/use-listen-request';
import { useListeningPlace } from '../hooks/use-listening-place';
import { useQuickVoice } from '../hooks/use-quick-voice';
import { useQuickVoiceSheet } from '../hooks/use-quick-voice-sheet';
import { useRecognitionLanguage } from '../hooks/use-recognition-language';
import { useResendQuickVoiceAdd } from '../hooks/use-resend-quick-voice-add';
import { planReviewFormSchema } from '../schemas/plan-review-form.schema';
import { findQuickVoiceNote } from '../utils/quick-voice-note.view-model';
import { AddedTodosNotice } from './added-todos-notice';
import { AiCreditDescription } from './ai-credit-description';
import { HeardWords } from './heard-words';
import { MicBlockedNote } from './mic-blocked-note';
import { PlanReview } from './plan-review';
import { QuickVoiceBubble } from './quick-voice-bubble';
import { QuickVoiceButton } from './quick-voice-button';
import { QuickVoiceNote } from './quick-voice-note';
import { QuickVoiceReview } from './quick-voice-review';
import { QuotaUsedUpNote } from './quota-used-up-note';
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
  const { t } = useTranslation(['voice', 'subscription']);
  const router = useRouter();
  const isFocused = useIsFocused();
  const place = useListeningPlace({ isRowHeld });
  const [{ state, store, level, isQuiet, locale }, voice] = useQuickVoice({ place });
  const isMicOpen = QuickVoicePolicy.isMicOpen(state);
  const isResting = QuickVoicePolicy.isResting(state);

  useResendQuickVoiceAdd();
  useListenRequest({ isHere: place.isHere, onListen: voice.listenAgain });

  const note = findQuickVoiceNote(state);
  // 닫히는 동안에도 마지막 내용을 보인다
  const shownNote = useRetainedValue(note);
  const [sheet, closeThen] = useQuickVoiceSheet({
    isNeeded: note != null && isFocused,
    onDismiss: voice.dismiss,
  });
  const review = match(shownNote)
    .with({ status: 'reviewing' }, (reviewing) => reviewing.review)
    .with({ status: 'adding' }, ({ adding }) => adding.review)
    .otherwise(() => null);
  const form = useForm({
    resolver: zodResolver(planReviewFormSchema),
    defaultValues: { actions: [] },
    values: review?.plan.form,
    mode: 'onChange',
  });

  const bubble = match(state)
    .returnType<ReactNode>()
    .with({ status: P.union('opening', 'listening', 'closing') }, () => (
      <>
        <HeardWords store={store} />
        <TalkingYarn level={level} isQuiet={isQuiet} />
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
    .with({ status: 'splitting' }, ({ reason }) => (
      <HStack gap={12} align="center">
        <TangledYarn size={TANGLED_YARN_SIZE} />
        <VStack flex={1} gap={8} align="start">
          <QuickVoiceBubble.Message>{t(`progress.${reason}`)}</QuickVoiceBubble.Message>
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

  const typeInsteadButton = (
    <Button variant="tertiary" onPress={() => closeThen(voice.typeInstead)}>
      {t('actions.typeInstead')}
    </Button>
  );
  const continueAsNoteButton = (
    <Button onPress={() => closeThen(voice.startVoiceNote)}>{t('actions.continueAsNote')}</Button>
  );

  /** 쪽지마다 위에 보일 내용과 아래에 고정할 버튼. 어느 쪽지에도 AI를 쓰지 않는 길이 하나는 있다 */
  const noteView = match(shownNote)
    .returnType<{ contents: ReactNode; footer: ReactNode } | null>()
    .with({ status: 'asking-split' }, ({ text, reason }) => ({
      contents: (
        <QuickVoiceNote title={t(`note.ask.${reason}`)} heardText={text}>
          <AiCreditDescription />
        </QuickVoiceNote>
      ),
      footer: (
        <ButtonGroup
          primary={<SplitButton onPress={voice.split}>{t(`actions.split.${reason}`)}</SplitButton>}
          secondary={
            <Button variant="tertiary" onPress={() => closeThen(voice.addAsOne)}>
              {t(`actions.addAsOne.${reason}`)}
            </Button>
          }
        />
      ),
    }))
    .with({ status: 'asking-consent' }, () => ({
      contents: <ConsentNote />,
      footer: <AiConsentPrompt.Actions onAgree={voice.agreeToAi} onLater={voice.putOffConsent} />,
    }))
    .with({ status: 'quota-used-up' }, ({ text, reason }) => ({
      contents: <QuotaUsedUpNote heardText={text} />,
      footer: (
        <QuotaUsedUpNote.Actions
          reason={reason}
          onAddAsOne={() => closeThen(voice.addAsOne)}
          onViewPremium={() =>
            closeThen(() =>
              router.navigate({ pathname: '/paywall', params: { feature: 'AI_PARSE' } }),
            )
          }
        />
      ),
    }))
    .with({ status: 'split-failed' }, ({ text, reason, failure }) => {
      const addAsOneButton = (
        <Button
          variant={failure.canRetry ? 'tertiary' : 'primary'}
          onPress={() => closeThen(voice.addAsOne)}
        >
          {t(`actions.addAsOne.${reason}`)}
        </Button>
      );
      return {
        contents: (
          <QuickVoiceNote
            title={failure.isOffline ? t('note.splitOffline') : t('note.splitFailed')}
            heardText={text}
          >
            <BottomSheet.Description>{t('note.heardKept')}</BottomSheet.Description>
            {failure.isFreeOfCharge && !failure.isOffline && (
              <BottomSheet.Description>{t('subscription:gate.notCharged')}</BottomSheet.Description>
            )}
          </QuickVoiceNote>
        ),
        footer: failure.canRetry ? (
          <ButtonGroup
            primary={
              <SplitButton onPress={voice.split}>{t(`actions.splitAgain.${reason}`)}</SplitButton>
            }
            secondary={addAsOneButton}
          />
        ) : (
          addAsOneButton
        ),
      };
    })
    .with({ status: P.union('reviewing', 'adding') }, (reviewing) => {
      const isAdding = reviewing.status === 'adding';
      const omittedTodoCount = review?.plan.omittedTodoCount ?? 0;
      return {
        contents: (
          <QueryErrorBoundary fallback={QuickVoiceReview.Error}>
            <Suspense fallback={<PlanReview.Loading />}>
              <Controller
                control={form.control}
                name="actions"
                render={({ field }) => (
                  <QuickVoiceReview
                    value={field.value}
                    onChange={(actions) => {
                      field.onChange(actions);
                      voice.keepReview({ omittedTodoCount, form: { actions } });
                    }}
                    omittedTodoCount={omittedTodoCount}
                    hasRepeatLimit={!isAdding && reviewing.hasRepeatLimit}
                  />
                )}
              />
            </Suspense>
          </QueryErrorBoundary>
        ),
        footer: (
          <ButtonGroup
            primary={
              <FormState
                control={form.control}
                render={({ isValid }) => (
                  <Watch
                    control={form.control}
                    name="actions"
                    render={(actions) => (
                      <PlanReview.ApplyButton
                        value={actions}
                        isDisabled={!isValid}
                        isLoading={isAdding}
                        onPress={() => voice.applyPlan({ omittedTodoCount, form: { actions } })}
                      />
                    )}
                  />
                )}
              />
            }
            secondary={
              <Button
                variant="tertiary"
                isDisabled={isAdding}
                onPress={voice.listenAgain}
                testID="quick-voice-restart"
              >
                {t('actions.sayAgain')}
              </Button>
            }
          />
        ),
      };
    })
    .with({ status: 'add-failed' }, ({ text, problem }) => ({
      contents: (
        <QuickVoiceNote
          title={
            problem === 'repeat-limit'
              ? t('note.repeatLimit', { amount: TODO_SERIES_LIMITS.MAX_ACTIVE_PER_USER })
              : t('note.addFailed')
          }
          heardText={text}
        >
          <BottomSheet.Description>{t('note.heardKept')}</BottomSheet.Description>
        </QuickVoiceNote>
      ),
      footer: match(problem)
        .returnType<ReactNode>()
        .with('refused', () => typeInsteadButton)
        .with('repeat-limit', () => (
          <ButtonGroup
            primary={<Button onPress={voice.addOnce}>{t('actions.addOnce')}</Button>}
            secondary={typeInsteadButton}
          />
        ))
        .with('not-sent', 'unconfirmed', () => (
          <ButtonGroup
            primary={<Button onPress={voice.retryAdd}>{t('actions.addAgain')}</Button>}
            secondary={typeInsteadButton}
          />
        ))
        .exhaustive(),
    }))
    .with({ status: 'limit-reached', limit: 'duration' }, ({ text }) => ({
      contents: (
        <QuickVoiceNote title={t('note.tooLong')} heardText={text}>
          <AiCreditIfNeeded text={text} />
        </QuickVoiceNote>
      ),
      footer: (
        <ButtonGroup
          primary={continueAsNoteButton}
          secondary={
            <Button variant="tertiary" onPress={voice.finishHere} testID="quick-voice-finish-here">
              {t('actions.finishHere')}
            </Button>
          }
        />
      ),
    }))
    .with({ status: 'limit-reached', limit: 'length' }, ({ text }) => ({
      contents: (
        <QuickVoiceNote title={t('note.tooLong')} heardText={text}>
          <BottomSheet.Description>{t('note.tooLongForSplit')}</BottomSheet.Description>
        </QuickVoiceNote>
      ),
      footer: <ButtonGroup primary={continueAsNoteButton} secondary={typeInsteadButton} />,
    }))
    .with({ status: 'mic-blocked' }, ({ problem }) => ({
      contents: (
        <MicBlockedNote problem={problem}>
          {problem === 'language-missing' && (
            <Box className="items-center pt-3">
              <RecognitionLanguageTabs value={locale} onValueChange={voice.changeLocale} />
            </Box>
          )}
        </MicBlockedNote>
      ),
      footer: (
        <MicBlockedNote.Actions
          problem={problem}
          onTypeInstead={() => closeThen(voice.typeInstead)}
          onListenAgain={voice.listenAgain}
          onLeaveForSettings={voice.dismiss}
        />
      ),
    }))
    .with(null, () => null)
    .exhaustive();

  return (
    <>
      {!place.isCovered && note == null && (
        <QuickVoice.Dock
          isFeedScrolling={isFeedScrolling}
          isRowHeld={isRowHeld}
          canRetreat={isResting}
        >
          <Box className="w-full max-w-md self-end" pointerEvents="box-none">
            {isResting
              ? restingNotice
              : bubble != null && <QuickVoiceBubble>{bubble}</QuickVoiceBubble>}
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
                title={t('coach.title')}
                description={t('coach.description')}
                placement="top"
                align="end"
                isPassThrough
                isEnabled={isResting}
                isDismissed={isMicOpen}
                shouldAutoOpen={shouldShowHint}
              >
                <CoachmarkPopover.Anchor />
              </CoachmarkPopover>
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

      <BottomSheet
        {...sheet}
        isDismissible={shownNote?.status !== 'adding'}
        footer={noteView?.footer}
      >
        {noteView?.contents}
      </BottomSheet>
    </>
  );
}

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
      className={cn(
        'rounded-full border border-separator bg-overlay shadow-[0px_4px_14px_rgba(0,0,0,0.1)]',
        className,
      )}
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

/** 구독이 서버에 닿는 중이면 기다린다. 확인되면 말하기가 스스로 이어서 나눈다 */
function SplitButton(props: ComponentProps<typeof Button>) {
  const isConfirmingPremium = useIsConfirmingPremium();

  return <Button isLoading={isConfirmingPremium} {...props} />;
}

/** 답하는 순간 동의 값이 바뀌어, 닫히는 동안 글이 뒤집히지 않게 처음 물은 뜻을 지킨다 */
function ConsentNote() {
  const { data: consent } = useQuery(useGetConsentQueryOptions());
  const [isRenewal] = useState(
    () => consent != null && ConsentPolicy.hasAgreedToAiDataSharing(consent),
  );

  return <AiConsentPrompt isRenewal={isRenewal} />;
}

/** 휴대폰이 할 일 하나로 읽을 수 있는 말이면 AI를 쓰지 않아 횟수를 말하지 않는다 */
function AiCreditIfNeeded({ text }: { text: string }) {
  const { timezone } = useDateFormatContext();
  const [locale] = useRecognitionLanguage();
  const now = useMinuteNow();
  const kind = QuickVoiceDraftPolicy.getKind(
    createQuickVoiceDraft({ text, locale, spokenAt: now }),
    timezone,
  );

  return kind === 'single' ? null : <AiCreditDescription />;
}
