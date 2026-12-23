import { zodResolver } from '@hookform/resolvers/zod';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import type { TodoScheduleChipsValue } from '@src/features/planning/todo/components/todo-schedule-chips';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import { shouldReopenRepeatPicker } from '@src/features/planning/todo/domains/todo-series.error';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useOpenTodoRepeatPicker } from '@src/features/planning/todo/hooks/use-open-todo-repeat-picker';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { useCreateRecurringTodoMutationOptions } from '@src/features/planning/todo/queries/todo-series.mutations';
import { useCreateTodoMutationOptions } from '@src/features/planning/todo/queries/todo.mutations';
import { QuickVoiceButton } from '@src/features/voice/components/quick-voice-button';
import { QuickVoiceQuota } from '@src/features/voice/components/quick-voice-quota';
import {
  QuickVoiceFailed,
  QuickVoiceListening,
  QuickVoicePlanning,
  QuickVoiceReview,
} from '@src/features/voice/components/quick-voice-steps';
import { SheetEdgeGlow } from '@src/features/voice/components/sheet-edge-glow';
import { useFormDraftAutosave } from '@src/shared/draft/use-form-draft-autosave';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  KeyboardBottomSheet,
  QueryErrorBoundary,
  useAppToast,
  VStack,
} from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { isEqual } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { Separator } from 'heroui-native';
import { Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match, P } from 'ts-pattern';

import {
  toChosenTodoCreateFormValues,
  toTodoCreation,
  toWrittenTodoFormValues,
} from '../apis/todo-create.mapper';
import { useAddTodoQuickVoice } from '../hooks/use-add-todo-quick-voice';
import { useCreatePastedTodos } from '../hooks/use-create-pasted-todos';
import { useFindTitleSchedule } from '../hooks/use-find-title-schedule';
import { useFocusTodoTitle } from '../hooks/use-focus-todo-title';
import { useIsTitleScheduleHintShown } from '../hooks/use-is-title-schedule-hint-shown';
import { useNotifyTodosCreated } from '../hooks/use-notify-todos-created';
import { useQuickVoiceDismiss } from '../hooks/use-quick-voice-dismiss';
import { useSubTodoTitlesEntry } from '../hooks/use-sub-todo-titles-entry';
import {
  type TodoCreateFormValues,
  todoCreateFormSchema,
} from '../schemas/todo-create-form.schema';
import { hasTodoCreateDraftText } from '../utils/todo-create-draft';
import { SubTodoTitlesInput } from './sub-todo-titles-input';
import { TitleScheduleHint } from './title-schedule-hint';
import { TODO_COMPOSER_CHIP_FIELDS, TodoComposerChips } from './todo-composer-chips';
import { TodoCreateTitleInput } from './todo-create-title-input';

// 칩 줄은 고른 칸과 제목에서 읽은 일정이 바뀔 때만 다시 그린다. 글자를 칠 때마다 그리지 않는다
const TODO_CREATE_CHIP_FIELDS = [...TODO_COMPOSER_CHIP_FIELDS, 'titleSchedule'] as const;

interface TodoCreateDraft {
  /** 초안이 없을 때의 빈 폼. 값이 이와 같아지면 초안을 지운다 */
  blankValues: TodoCreateFormValues;
  saveDraft: (values: TodoCreateFormValues) => void;
  clearDraft: () => void;
  /** 닫은 뒤 다시 열면 쓰던 값이 돌아온다. 값을 채워 연 창("하나 더 만들기"·링크)은 초안을 남기지 않는다 */
  isResumable: boolean;
}

interface TodoCreateFormProps {
  defaultValues: TodoCreateFormValues;
  draft: TodoCreateDraft;
  /** "하나 더 만들기"로 다른 할 일을 채워 열었다 */
  isCopy: boolean;
  /** 새 기능 소개처럼 말하기를 권한 화면에서 왔다. 열리면 바로 동의·마이크를 거쳐 듣기 시작한다 */
  isVoiceStartRequested: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onClose: () => void;
  /** 닫기 애니메이션 없이 바로 다른 화면으로 떠날 때(구독 화면 이동) */
  onExit: () => void;
  onMemoChanged: () => void;
}

export function TodoCreateForm({
  defaultValues,
  draft,
  isCopy,
  isVoiceStartRequested,
  isOpen,
  onOpenChange,
  onClose,
  onExit,
  onMemoChanged,
}: TodoCreateFormProps) {
  const { t } = useTranslation('todo');
  const { t: tVoice } = useTranslation('voice');
  const reportUnexpectedError = useReportUnexpectedError('todo');
  const toast = useAppToast();
  const router = useRouter();
  const [date] = useTodoSheetDateKey();

  const [isVoiceHintPending] = useMyPendingCoachmark('voice-quick-start');
  const { type: aiParseQuotaType } = useQuotaStatus('AI_PARSE');

  const form = useForm({
    resolver: zodResolver(todoCreateFormSchema),
    defaultValues,
  });
  const discardDraft = useFormDraftAutosave(form.subscribe, {
    initialValues: draft.blankValues,
    saveDraft: draft.saveDraft,
    clearDraft: draft.clearDraft,
  });
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const [hasTouchedForm, setHasTouchedForm] = useState(false);
  const hasStartedRequestedVoiceRef = useRef(false);

  const createTodo = useMutation(useCreateTodoMutationOptions());
  const createRecurringTodo = useMutation(useCreateRecurringTodoMutationOptions());
  const notifyTodosCreated = useNotifyTodosCreated();
  const findTitleSchedule = useFindTitleSchedule();
  const openRepeatPicker = useOpenTodoRepeatPicker();
  const focusTitle = useFocusTodoTitle(form.setFocus);
  const subTodoEntry = useSubTodoTitlesEntry(focusTitle);

  const readTitle = (title: string) => {
    const { startDate, ignoredTitleTexts, titleSchedule } = form.getValues();
    const next = findTitleSchedule(title, { startDate, ignoredTexts: ignoredTitleTexts });
    if (!isEqual(next, titleSchedule)) {
      form.setValue('titleSchedule', next, { shouldDirty: true });
    }
  };

  const changeTitle = (title: string) => {
    form.setValue('title', title, { shouldDirty: true, shouldValidate: true });
    readTitle(title);
  };

  const changeChosenFields = (next: TodoScheduleChipsValue) => {
    const chosen = toChosenTodoCreateFormValues(form.getValues(), next);
    const options = { shouldDirty: true };
    form.setValue('startDate', chosen.startDate, options);
    form.setValue('endDate', chosen.endDate, options);
    form.setValue('scheduledTime', chosen.scheduledTime, options);
    form.setValue('isAllDay', chosen.isAllDay, options);
    form.setValue('repeat', chosen.repeat, options);
    form.setValue('priority', chosen.priority, options);
    form.setValue('reminderMinutes', chosen.reminderMinutes, options);
    form.setValue('visibility', chosen.visibility, options);
    form.setValue('categoryId', chosen.categoryId, options);
    form.setValue('ignoredTitleTexts', chosen.ignoredTitleTexts, options);
    form.setValue('titleSchedule', chosen.titleSchedule, options);
  };

  const [voice, voiceControls] = useAddTodoQuickVoice({
    getTitle: () => form.getValues('title'),
    onTitleChange: changeTitle,
    onExit,
  });
  const startRequestedVoice = useEffectEvent(() => {
    voiceControls.start().catch(reportUnexpectedError);
  });

  // 이번 달 AI를 다 썼으면 말로 하라고 권하지 않는다. 직접 입력은 계속 된다
  const canSuggestVoice = aiParseQuotaType !== 'used-up';
  const isVoiceHintShown = canSuggestVoice && isVoiceHintPending;
  const isTitleScheduleHintShown = useIsTitleScheduleHintShown({
    isVoiceHintShown,
    isPrefilled: defaultValues.title !== '' || isVoiceStartRequested,
  });
  const voiceDismiss = useQuickVoiceDismiss({
    state: voice.state,
    onCancelCapture: voiceControls.cancel,
    onCancelPlanning: voiceControls.cancelPlanning,
    onDiscardPlan: onClose,
  });

  useOnScreenBlur(voiceControls.interrupt);
  // 시트가 다 열린 뒤 한 번만 시작한다. 동의·마이크를 거절하면 시트에 남아 마이크로 다시 시도한다
  useEffect(() => {
    if (!isVoiceStartRequested || !isOpen || hasStartedRequestedVoiceRef.current) {
      return;
    }
    hasStartedRequestedVoiceRef.current = true;
    startRequestedVoice();
  }, [isVoiceStartRequested, isOpen]);

  const finish = () => {
    discardDraft();
    onClose();
  };

  // 닫는 동안에도 불려 토스트가 닫히는 시트가 아니라 아래 화면에 뜬다
  const finishCreated = (todos: readonly Todo[]) => {
    finish();
    notifyTodosCreated(todos);
  };

  const pastedTodos = useCreatePastedTodos({
    getValues: () => form.getValues(),
    isCopy,
    onCreated: finishCreated,
    onKeptAsOne: focusTitle,
  });

  // 실패는 여기서 받지 않는다. RHF가 실패로 알아야 isSubmitSuccessful이 꺼진 채 남아 다시 보낼 수 있다
  const submitTodo = form.handleSubmit(async (formValues) => {
    const { values, subTodoTitles, composition } = toTodoCreation(formValues, { isCopy });
    const { repeat } = values;
    if (repeat == null) {
      finishCreated([await createTodo.mutateAsync({ values, subTodoTitles, composition })]);

      return;
    }
    // 반복은 첫 회차가 생긴 날을 알린다
    const { todo } = await createRecurringTodo.mutateAsync({
      values: { ...values, repeat },
      subTodoTitles,
      composition,
    });
    finishCreated([todo]);
  });

  const reopenRepeatPicker = async () => {
    const written = toWrittenTodoFormValues(form.getValues());
    const next = await openRepeatPicker(written, { onCloseStart: subTodoEntry.returnFocus });
    if (next != null) {
      changeChosenFields({ ...written, ...TodoSchedulePolicy.withRepeat(written, next) });
    }
  };

  // isSubmitting은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 할 일을 하나 더 만든다
  const handleSavePress = useSingleTap(() => {
    submitTodo().catch((error: unknown) => {
      // 안내는 mutation 토스트가 맡고 시트와 입력값은 그대로 남긴다. 루트 overlay에서는 경계로 보내면 앱 전체가 내려간다
      if (shouldReopenRepeatPicker(error)) {
        reopenRepeatPicker().catch(reportUnexpectedError);
      }
    });
  });

  // 저장 중이거나 저장해 닫히는 중에는 아무 일도 하지 않는다. 시트를 닫으면 저장 결과를 볼 수 없다
  const handleTitleSubmit = (title: string, isSubmitLocked: boolean) => {
    if (isSubmitLocked) {
      return;
    }
    if (title.trim().length === 0) {
      onClose();

      return;
    }
    handleSavePress();
  };

  // 저장하는 중에 닫으면 저장 결과가 알리고, 만들었거나 말로 한 계획을 고르던 중이면 이어 쓸 글이 없다
  const isWriting =
    !createTodo.isPending &&
    !createRecurringTodo.isPending &&
    !createTodo.isSuccess &&
    !createRecurringTodo.isSuccess &&
    !pastedTodos.isCreated &&
    voice.state.status !== 'review';

  // 쓰던 글은 초안으로 남아 있다. 연 때와 달라진 것이 없으면 알리지 않는다
  const handleCloseStart = () => {
    const values = form.getValues();
    if (
      !draft.isResumable ||
      !isWriting ||
      !hasTodoCreateDraftText(values) ||
      isEqual(values, form.formState.defaultValues)
    ) {
      return;
    }
    toast.toast(t('toast.draftKept'), {
      action: {
        label: t('toast.resumeDraft'),
        onPress: () => router.push({ pathname: '/todo/new', params: { date } }),
      },
    });
  };

  return (
    <KeyboardBottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onCloseStart={handleCloseStart}
      backgroundDecoration={
        voice.state.status === 'listening' && <SheetEdgeGlow level={voice.level} />
      }
      isDraggable={voiceDismiss.isDraggable}
      onDismissRequest={voiceDismiss.onDismissRequest}
    >
      {match(voice.state)
        .with({ status: P.union('preparing', 'listening', 'paused', 'finalizing') }, () => (
          <QuickVoiceListening
            state={voice.state}
            level={voice.level}
            isQuiet={voice.isQuiet}
            locale={voice.locale}
            onLocaleChange={voiceControls.changeLocale}
            onFinish={voiceControls.finish}
            onCancel={voiceControls.cancel}
            onResume={voiceControls.resume}
            onContinueAsVoiceNote={() => {
              voiceControls.continueAsVoiceNote().catch(reportUnexpectedError);
            }}
          />
        ))
        .with({ status: 'planning' }, () => (
          <QuickVoicePlanning
            transcript={voice.state.transcript}
            onCancel={voiceControls.cancelPlanning}
          />
        ))
        .with({ status: 'review' }, ({ plan, isCharged }) => (
          // 고르는 단계. 카드가 쓰는 조회가 실패해도 시트(루트 overlay)가 앱 경계까지 터지지 않게 이 안에서 처리한다
          <QueryErrorBoundary fallback={QuickVoiceReview.Error}>
            <Suspense fallback={<QuickVoiceReview.Loading />}>
              <Watch
                control={form.control}
                name="categoryId"
                render={(categoryId) => (
                  <QuickVoiceReview
                    plan={plan}
                    isCharged={isCharged}
                    fallbackCategoryId={categoryId}
                    onMemoChanged={onMemoChanged}
                    onApplied={finish}
                    onRestart={() => {
                      voiceControls.restart().catch(reportUnexpectedError);
                    }}
                    onTypeInstead={voiceControls.typeInstead}
                  />
                )}
              />
            </Suspense>
          </QueryErrorBoundary>
        ))
        .with({ status: P.union('idle', 'failed') }, () => (
          <VStack gap={12} testID="todo-add-sheet" onTouchStart={() => setHasTouchedForm(true)}>
            <TitleScheduleHint
              isShown={isTitleScheduleHintShown && !isTitleFocused}
              isDismissed={isTitleScheduleHintShown && hasTouchedForm}
            />

            <QuickVoiceFailed
              state={voice.state}
              isConsentRequired={voice.isConsentRequired}
              isTypedTextKept={voice.isTypedTextKept}
              onResume={voiceControls.resume}
              onRetryPlanning={voiceControls.retryPlanning}
              onFinish={voiceControls.finish}
            />

            <Controller
              control={form.control}
              name="title"
              render={({ field, fieldState, formState: { isSubmitting, isSubmitSuccessful } }) => (
                <TodoCreateTitleInput
                  ref={field.ref}
                  value={field.value}
                  onChange={(title) => {
                    field.onChange(title);
                    readTitle(title);
                  }}
                  onLinesPaste={(pasted) => {
                    pastedTodos.offer(pasted).catch(reportUnexpectedError);
                  }}
                  error={fieldState.error}
                  isVoiceFailed={voice.state.status === 'failed'}
                  // 처음 안내는 키보드 없이 띄운다. 키보드 뒤로 잘리거나 첫 탭을 빼앗지 않게 하려는 것이다
                  isAutoFocusDeferred={
                    isVoiceHintShown || isTitleScheduleHintShown || isVoiceStartRequested
                  }
                  isVoiceRestarting={voice.isRestarting}
                  onFocusChange={setIsTitleFocused}
                  onSubmitEditing={() =>
                    handleTitleSubmit(
                      field.value,
                      // 저장하면 시트가 내려가는 동안에도 같은 제목이 남아 있다. 그동안 다시 보내지 않는다
                      isSubmitting || isSubmitSuccessful || pastedTodos.isCreated,
                    )
                  }
                  onRevalidate={() => {
                    form.trigger('title').catch(reportUnexpectedError);
                  }}
                />
              )}
            />

            <Watch
              control={form.control}
              name="subTodoTitles"
              render={(subTodoTitles) =>
                (subTodoEntry.isOpened || subTodoTitles.length > 0) && (
                  <SubTodoTitlesInput
                    ref={subTodoEntry.inputRef}
                    value={subTodoTitles}
                    onChange={(titles) =>
                      form.setValue('subTodoTitles', titles, { shouldDirty: true })
                    }
                    isFocusedOnMount={subTodoEntry.isOpened}
                    onLeave={subTodoEntry.close}
                  />
                )
              }
            />

            <Watch
              control={form.control}
              name={TODO_CREATE_CHIP_FIELDS}
              render={() => (
                <TodoComposerChips
                  value={toWrittenTodoFormValues(form.getValues())}
                  onChange={changeChosenFields}
                  onPickerCloseStart={subTodoEntry.returnFocus}
                  isUnsetHidden
                  onSubTodosPress={subTodoEntry.open}
                />
              )}
            />

            <Separator thickness={1} className="bg-gray-2" />

            <HStack gap={8} align="center" justify="end">
              <QuickVoiceQuota />
              <CoachmarkPopover
                kind="voice-quick-start"
                // 한 줄이라야 바로 위 날짜·공개·카테고리 칩을 가리지 않는다
                description={tVoice('coach.quickStart')}
                placement="left"
                align="center"
                isEnabled={canSuggestVoice && !isTitleFocused}
                isPassThrough
                isDismissed={hasTouchedForm}
              >
                <QuickVoiceButton
                  onPress={() => {
                    voiceControls.start().catch(reportUnexpectedError);
                  }}
                  testID="todo-quick-voice-button"
                />
              </CoachmarkPopover>
              <FormState
                control={form.control}
                render={({ isValid, isSubmitting, isSubmitSuccessful }) => (
                  <TodoComposerSubmitButton
                    isDisabled={
                      !isValid || isSubmitting || isSubmitSuccessful || pastedTodos.isCreated
                    }
                    isSubmitting={isSubmitting || isSubmitSuccessful || pastedTodos.isCreated}
                    onPress={() => handleSavePress()}
                    testID="todo-add-submit"
                  />
                )}
              />
            </HStack>
          </VStack>
        ))
        .exhaustive()}
    </KeyboardBottomSheet>
  );
}
