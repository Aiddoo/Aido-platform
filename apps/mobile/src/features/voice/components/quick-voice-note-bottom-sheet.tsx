import { TODO_SERIES_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { AiConsentPrompt } from '@src/features/identity/consent/components/ai-consent-prompt';
import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useTranslation } from '@src/shared/i18n';
import { BottomSheet, Box, Button, ButtonGroup, QueryErrorBoundary } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { type ComponentProps, type ReactNode, Suspense, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match, P } from 'ts-pattern';

import { createQuickVoiceDraft, QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import type { QuickVoiceActions, QuickVoiceListening } from '../hooks/use-quick-voice';
import { useQuickVoiceSheet } from '../hooks/use-quick-voice-sheet';
import { useRecognitionLanguage } from '../hooks/use-recognition-language';
import { planReviewFormSchema } from '../schemas/plan-review-form.schema';
import { findQuickVoiceNote } from '../utils/quick-voice-note.view-model';
import { AiCreditDescription } from './ai-credit-description';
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
    <BottomSheet
      {...sheet}
      isDismissible={shownNote?.status !== 'adding'}
      footer={noteView?.footer}
    >
      {noteView?.contents}
    </BottomSheet>
  );
}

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
