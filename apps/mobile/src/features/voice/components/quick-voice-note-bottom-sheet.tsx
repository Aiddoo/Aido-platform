import { TODO_SERIES_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { AiConsentPrompt } from '@src/features/identity/consent/components/ai-consent-prompt';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useTranslation } from '@src/shared/i18n';
import { AiIcon, BottomSheet, Box, Button, ButtonGroup, QueryErrorBoundary } from '@src/shared/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { type ReactNode, Suspense } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match, P } from 'ts-pattern';

import type { QuickVoiceActions, QuickVoiceListening } from '../hooks/use-quick-voice';
import { useQuickVoiceSheet } from '../hooks/use-quick-voice-sheet';
import { planReviewFormSchema } from '../schemas/plan-review-form.schema';
import { findQuickVoiceNote } from '../utils/quick-voice-note.view-model';
import { MicBlockedNote } from './mic-blocked-note';
import { PlanReview } from './plan-review';
import { QuickVoiceNote } from './quick-voice-note';
import { QuickVoiceReview } from './quick-voice-review';
import { QuotaUsedUpNote } from './quota-used-up-note';
import { RecognitionLanguageTabs } from './recognition-language-tabs';

interface QuickVoiceNoteBottomSheetProps extends Pick<QuickVoiceListening, 'state' | 'locale'> {
  voice: QuickVoiceActions;
}

/** 말하기가 사용자에게 고르게 하는 쪽지 시트. 닫히는 동안에도 마지막 쪽지를 보인다 */
export function QuickVoiceNoteBottomSheet({
  state,
  locale,
  voice,
}: QuickVoiceNoteBottomSheetProps) {
  const { t } = useTranslation(['voice', 'subscription']);
  const router = useRouter();
  const isFocused = useIsFocused();
  const fontScaledSize = useFontScaledSize();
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
    ...(review != null && { values: review.plan.form }),
    mode: 'onChange',
  });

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
    .with({ status: 'asking-consent' }, ({ isRenewal }) => ({
      contents: <AiConsentPrompt isRenewal={isRenewal} />,
      footer: <AiConsentPrompt.Actions onAgree={voice.agreeToAi} onLater={voice.putOffConsent} />,
    }))
    .with({ status: 'ai-missed', miss: { cause: 'quota-used-up' } }, ({ text, kind }) => ({
      contents: <QuotaUsedUpNote heardText={text} />,
      footer: (
        <QuotaUsedUpNote.Actions
          kind={kind}
          onAddAsOne={() => closeThen(voice.addAsOne)}
          onViewPremium={() =>
            closeThen(() =>
              router.navigate({ pathname: '/paywall', params: { feature: 'AI_PARSE' } }),
            )
          }
        />
      ),
    }))
    // AI를 미룬 사람에게는 AI 없는 길이 먼저다
    .with({ status: 'ai-missed', miss: { cause: 'consent-put-off' } }, ({ text, kind }) => ({
      contents: <QuickVoiceNote title={t('note.heard')} heardText={text} />,
      footer: (
        <ButtonGroup
          primary={
            <Button onPress={() => closeThen(voice.addAsOne)}>
              {t(`actions.addAsOne.${kind}`)}
            </Button>
          }
          secondary={
            <Button variant="tertiary" onPress={voice.split}>
              <AiIcon
                width={fontScaledSize(20)}
                height={fontScaledSize(20)}
                colorClassName="text-foreground"
              />
              <Button.Label>{t('actions.splitWithAi')}</Button.Label>
            </Button>
          }
        />
      ),
    }))
    .with({ status: 'ai-missed', miss: { cause: 'nothing-found' } }, ({ text, kind, miss }) => ({
      contents: (
        <QuickVoiceNote title={t('note.nothingFound')} heardText={text}>
          {miss.isFreeOfCharge && <NotChargedDescription />}
        </QuickVoiceNote>
      ),
      footer: (
        <ButtonGroup
          primary={<Button onPress={voice.listenAgain}>{t('actions.sayAgain')}</Button>}
          secondary={
            <Button variant="tertiary" onPress={() => closeThen(voice.addAsOne)}>
              {t(`actions.addAsOne.${kind}`)}
            </Button>
          }
        />
      ),
    }))
    .with(
      { status: 'ai-missed', miss: { cause: P.union('offline', 'failed') } },
      ({ text, kind, miss }) => {
        const canRetry = miss.cause === 'offline' || miss.canRetry;
        const addAsOneButton = (
          <Button
            variant={canRetry ? 'tertiary' : 'primary'}
            onPress={() => closeThen(voice.addAsOne)}
          >
            {t(`actions.addAsOne.${kind}`)}
          </Button>
        );
        return {
          contents: (
            <QuickVoiceNote
              title={miss.cause === 'offline' ? t('note.splitOffline') : t('note.splitFailed')}
              heardText={text}
            >
              {miss.cause === 'failed' && miss.isFreeOfCharge && <NotChargedDescription />}
            </QuickVoiceNote>
          ),
          footer: canRetry ? (
            <ButtonGroup
              primary={<Button onPress={voice.split}>{t('actions.splitAgain')}</Button>}
              secondary={addAsOneButton}
            />
          ) : (
            addAsOneButton
          ),
        };
      },
    )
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
        />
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
      contents: <QuickVoiceNote title={t('note.tooLong')} heardText={text} />,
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
    <BottomSheet
      {...sheet}
      isDismissible={shownNote?.status !== 'adding'}
      footer={noteView?.footer}
    >
      {noteView?.contents}
    </BottomSheet>
  );
}

/** 횟수를 세지 않는 사람에게는 차감 이야기를 하지 않는다 */
function NotChargedDescription() {
  const { t } = useTranslation('subscription');
  const { status } = useQuotaStatus('AI_PARSE');

  return (
    status.type !== 'untracked' && (
      <BottomSheet.Description>{t('gate.notCharged')}</BottomSheet.Description>
    )
  );
}
