import { zodResolver } from '@hookform/resolvers/zod';
import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import { isRepeatRuleRejected } from '@src/features/planning/todo/domains/todo-series.error';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useFindTitleSchedule } from '@src/features/planning/todo/hooks/use-find-title-schedule';
import { useOpenTodoRepeatPicker } from '@src/features/planning/todo/hooks/use-open-todo-repeat-picker';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { useCreateRecurringTodoMutationOptions } from '@src/features/planning/todo/queries/todo-series.mutations';
import { useCreateTodoMutationOptions } from '@src/features/planning/todo/queries/todo.mutations';
import type { TodoComposerFormValues } from '@src/features/planning/todo/schemas/todo-form.schema';
import { QuickVoiceButton } from '@src/features/voice/components/quick-voice-button';
import {
  QuickVoiceFailed,
  QuickVoiceListening,
  QuickVoicePlanning,
  QuickVoiceReview,
} from '@src/features/voice/components/quick-voice-steps';
import { SheetEdgeGlow } from '@src/features/voice/components/sheet-edge-glow';
import { useResendQuickVoiceAdd } from '@src/features/voice/hooks/use-resend-quick-voice-add';
import { useFormDraftAutosave } from '@src/shared/draft/use-form-draft-autosave';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import { Box, KeyboardBottomSheet, QueryErrorBoundary, useAppToast, VStack } from '@src/shared/ui';
import { useMutation, usePrefetchQuery } from '@tanstack/react-query';
import { isEqual } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { type RefObject, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match, P } from 'ts-pattern';

import {
  toChosenTodoCreateFormValues,
  toTodoCreation,
  toWrittenTodoFormValues,
} from '../apis/todo-create.mapper';
import { useAddTodoQuickVoice } from '../hooks/use-add-todo-quick-voice';
import { useCreatePastedTodos } from '../hooks/use-create-pasted-todos';
import { useFocusTodoTitle } from '../hooks/use-focus-todo-title';
import { useIsTitleScheduleHintShown } from '../hooks/use-is-title-schedule-hint-shown';
import { useQuickVoiceDismiss } from '../hooks/use-quick-voice-dismiss';
import {
  type TodoCreateFormValues,
  todoCreateFormSchema,
} from '../schemas/todo-create-form.schema';
import { formatTodoAddedMessage } from '../utils/todo-added-message.view-model';
import { hasTodoCreateDraftText } from '../utils/todo-create-draft';
import { QuickVoiceHint, TitleScheduleHint } from './composer-hint';
import { SubTodoTitlesInput, type SubTodoTitlesInputHandle } from './sub-todo-titles-input';
import { TODO_COMPOSER_CHIP_FIELDS, TodoComposerChips } from './todo-composer-chips';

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
}: TodoCreateFormProps) {
  const { t } = useTranslation('todo');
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
  const [hasOpenStarted, setHasOpenStarted] = useState(false);
  const hasStartedRequestedVoiceRef = useRef(false);

  const createTodo = useMutation(useCreateTodoMutationOptions());
  const createRecurringTodo = useMutation(useCreateRecurringTodoMutationOptions());
  const notifyTodosCreated = useNotifyTodosCreated();
  const findTitleSchedule = useFindTitleSchedule();
  const openRepeatPicker = useOpenTodoRepeatPicker();
  // 제목에 시각을 쓰면 나타나는 시간 칩이 자리 잡기 없이 바로 보이게 표기 설정을 미리 받는다
  usePrefetchQuery(useGetPreferenceQueryOptions());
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

  const changeChosenFields = (next: TodoComposerFormValues) => {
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
    isRecoverable: draft.isResumable,
    getTitle: () => form.getValues('title'),
    onTitleChange: changeTitle,
    onExit,
  });
  useResendQuickVoiceAdd();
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
  // 처음 안내는 키보드 없이 띄운다. 키보드 뒤로 잘리거나 첫 탭을 빼앗지 않게 하려는 것이다
  const shouldFocusTitleOnOpen = !(
    isVoiceHintShown ||
    isTitleScheduleHintShown ||
    isVoiceStartRequested
  );
  const voiceDismiss = useQuickVoiceDismiss({
    state: voice.state,
    onCancelCapture: voiceControls.cancel,
    onCancelPlanning: voiceControls.cancelPlanning,
    onDiscardPlan: () => {
      voiceControls.discardHeard();
      onClose();
    },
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
    voiceControls.settle();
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
      if (isRepeatRuleRejected(error)) {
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

  // 말하고 고르는 동안에는 그 단계가 자기 버튼을 갖는다
  const isComposing = voice.state.status === 'idle' || voice.state.status === 'failed';

  // 쓰던 글은 초안으로 남아 있다. 연 때와 달라진 것이 없으면 알리지 않는다
  const handleCloseStart = () => {
    const values = form.getValues();
    // 들은 말까지 지우고 닫았다. 다음에 열 때 되살리지 않는다
    if (isComposing && values.title.trim() === '') {
      voiceControls.discardHeard();
    }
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

  const startVoice = () => {
    voiceControls.start().catch(reportUnexpectedError);
  };

  return (
    <KeyboardBottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onOpenStart={() => {
        setHasOpenStarted(true);
        if (shouldFocusTitleOnOpen) {
          form.setFocus('title');
        }
      }}
      onCloseStart={handleCloseStart}
      backgroundDecoration={
        voice.state.status === 'listening' && <SheetEdgeGlow level={voice.level} />
      }
      isDraggable={voiceDismiss.isDraggable}
      onDismissRequest={voiceDismiss.onDismissRequest}
      footer={
        isComposing && (
          <Box onTouchStart={() => setHasTouchedForm(true)}>
            <Watch
              control={form.control}
              name={TODO_CREATE_CHIP_FIELDS}
              render={() => (
                <TodoComposerChips
                  value={toWrittenTodoFormValues(form.getValues())}
                  onChange={changeChosenFields}
                  onPickerCloseStart={subTodoEntry.returnFocus}
                  onSubTodosPress={subTodoEntry.open}
                >
                  <Watch
                    control={form.control}
                    name="title"
                    render={(title) => {
                      const isBlank = title.trim() === '';

                      return (
                        <>
                          {/* 쓸 글이 없으면 말하기, 있으면 저장이다. 듣기에 실패했으면 옮겨 둔 글이 있어도 다시 말할 수 있다 */}
                          {(isBlank || voice.state.status === 'failed') && (
                            <QuickVoiceButton
                              onPress={startVoice}
                              testID="todo-quick-voice-button"
                            />
                          )}
                          {!isBlank && (
                            <FormState
                              control={form.control}
                              render={({ isValid, isSubmitting, isSubmitSuccessful }) => {
                                const isSaving =
                                  isSubmitting || isSubmitSuccessful || pastedTodos.isCreated;

                                return (
                                  <TodoComposerSubmitButton
                                    isDisabled={!isValid || isSaving}
                                    isSubmitting={isSaving}
                                    onPress={() => handleSavePress()}
                                    testID="todo-add-submit"
                                  />
                                );
                              }}
                            />
                          )}
                        </>
                      );
                    }}
                  />
                </TodoComposerChips>
              )}
            />
          </Box>
        )
      }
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
                    requestStore={voiceControls.applyRequestStore}
                    onSaved={voiceControls.settle}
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
          <VStack
            gap={8}
            className="-mb-3 pt-4"
            testID="todo-add-sheet"
            onTouchStart={() => setHasTouchedForm(true)}
          >
            {/* 안내가 앉는 자리는 본문 간격에 들지 않게 묶어 띄운다 */}
            <Box className="absolute inset-x-0 top-0">
              <TitleScheduleHint
                isEnabled={isTitleScheduleHintShown && !isTitleFocused}
                isDismissed={isTitleScheduleHintShown && hasTouchedForm}
              />
              <QuickVoiceHint
                isEnabled={canSuggestVoice && !isTitleFocused}
                isDismissed={hasTouchedForm}
              />
            </Box>

            <QuickVoiceFailed
              state={voice.state}
              isConsentRequired={voice.isConsentRequired}
              isTypedTextKept={voice.isTypedTextKept}
              onResume={voiceControls.resume}
              onRetryPlanning={voiceControls.retryPlanning}
              onFinish={voiceControls.finish}
            />

            <Watch
              control={form.control}
              name="titleSchedule"
              render={(titleSchedule) => (
                <Controller
                  control={form.control}
                  name="title"
                  render={({ field, formState: { isSubmitting, isSubmitSuccessful } }) => (
                    <TodoTitleInput
                      ref={field.ref}
                      testID="todo-add-title-input"
                      value={field.value}
                      highlights={titleSchedule?.spans}
                      onChange={(title) => {
                        field.onChange(title);
                        readTitle(title);
                      }}
                      onPastedLines={(text) => {
                        pastedTodos.offer(text).catch(reportUnexpectedError);
                      }}
                      // 열릴 때는 시트가 포커스한다. 열린 뒤 듣기를 마치고 돌아온 칸만 스스로 포커스한다
                      autoFocus={
                        hasOpenStarted &&
                        !voice.isRestarting &&
                        (voice.state.status === 'failed' || shouldFocusTitleOnOpen)
                      }
                      onFocus={() => setIsTitleFocused(true)}
                      onBlur={() => setIsTitleFocused(false)}
                      onSubmitEditing={() =>
                        handleTitleSubmit(
                          field.value,
                          // 저장하면 시트가 내려가는 동안에도 같은 제목이 남아 있다. 그동안 다시 보내지 않는다
                          isSubmitting || isSubmitSuccessful || pastedTodos.isCreated,
                        )
                      }
                    />
                  )}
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
          </VStack>
        ))
        .exhaustive()}
    </KeyboardBottomSheet>
  );
}

/**
 * 만든 할 일이 어디에 생겼는지 알린다. 보던 날이면 그 줄을 잠깐 밝히고, 다른 날이면 그 날로 가는 버튼이 달린
 * 토스트를 띄운다. 여러 개를 만들면 첫 줄만 밝혀져 몇 개인지 토스트로 함께 알린다
 */
function useNotifyTodosCreated(): (todos: readonly Pick<Todo, 'id' | 'startDate'>[]) => void {
  const { t } = useTranslation('todo');
  const toast = useAppToast();
  const [viewedDate] = useTodoSheetDateKey();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const todoHighlightStore = useTodoHighlightStore();

  return (todos) => {
    const shown = todos.find((todo) => todo.startDate === viewedDate);
    const elsewhere = todos.find((todo) => todo.startDate !== viewedDate);
    if (shown != null) {
      todoHighlightStore.highlight(shown.id);
    }
    if (elsewhere == null) {
      if (todos.length > 1) {
        toast.success(t('toast.todosAdded', { count: todos.length }));
      }

      return;
    }
    const { id, startDate } = elsewhere;
    toast.success(
      todos.length > 1
        ? t('toast.todosAdded', { count: todos.length })
        : formatTodoAddedMessage(elsewhere, todayKey, dateFormatContext),
      {
        action: {
          label: t('toast.viewAdded'),
          onPress: () => {
            dismissToTab({ pathname: '/feed', params: { date: startDate } });
            todoHighlightStore.highlight(id);
          },
        },
      },
    );
  };
}

interface SubTodoTitlesEntry {
  inputRef: RefObject<SubTodoTitlesInputHandle | null>;
  /** 아직 쓴 하위 할 일이 없어도 빈 칸을 보인다 */
  isOpened: boolean;
  /** "더 보기"에서 하위 할 일을 골랐다. 그 시트가 닫히면 새 칸으로 간다 */
  open: () => void;
  /** 빈 칸을 접고 제목 칸으로 돌아간다 */
  close: () => void;
  /** 고르기 시트가 닫힐 때 쓰던 칸으로 키보드를 돌린다 */
  returnFocus: () => void;
}

/** 작성 창의 하위 할 일 칸을 열고 닫으며, 고르기 시트가 닫힌 뒤 커서가 갈 칸을 정한다 */
function useSubTodoTitlesEntry(focusTitle: () => void): SubTodoTitlesEntry {
  const inputRef = useRef<SubTodoTitlesInputHandle>(null);
  const [isOpened, setIsOpened] = useState(false);
  // 고른 답이 먼저 오고 시트는 그 뒤에 닫힌다. 닫힐 때 제목 칸이 커서를 가져가지 않게 기억해 둔다
  const isFocusPendingRef = useRef(false);

  return {
    inputRef,
    isOpened,
    open: () => {
      isFocusPendingRef.current = true;
      setIsOpened(true);
    },
    close: () => {
      setIsOpened(false);
      focusTitle();
    },
    returnFocus: () => {
      if (!isFocusPendingRef.current) {
        focusTitle();

        return;
      }
      isFocusPendingRef.current = false;
      // 방금 열린 칸은 다음 프레임에야 그려진다
      requestAnimationFrame(() => inputRef.current?.focusNewRow());
    },
  };
}
