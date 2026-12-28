import { TODO_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import type { SubTodoTitlesInputHandle } from '@src/features/planning/todo/components/sub-todo-titles-input';
import { SubTodoTitlesInput } from '@src/features/planning/todo/components/sub-todo-titles-input';
import { TodoComposerBottomSheet } from '@src/features/planning/todo/components/todo-composer-bottom-sheet';
import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import { isRepeatRuleRejected } from '@src/features/planning/todo/domains/todo-series.error';
import { findRejectedTodoField } from '@src/features/planning/todo/domains/todo.error';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useFindTitleSchedule } from '@src/features/planning/todo/hooks/use-find-title-schedule';
import { useOpenTodoRepeatPicker } from '@src/features/planning/todo/hooks/use-open-todo-repeat-picker';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { useCreateRecurringTodoMutationOptions } from '@src/features/planning/todo/queries/todo-series.mutations';
import { useCreateTodoMutationOptions } from '@src/features/planning/todo/queries/todo.mutations';
import { todoCreateParamsSchema } from '@src/features/planning/todo/schemas/todo-params.schema';
import { DictationButton } from '@src/features/voice/components/dictation-button';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { useFormDraftAutosave } from '@src/shared/draft/use-form-draft-autosave';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import { Box, useAppToast, useSheetRoute, CalendarIcon } from '@src/shared/ui';
import { useMutation, usePrefetchQuery } from '@tanstack/react-query';
import { isEqual, noop, pick } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { type RefObject, useRef, useState, type ComponentProps } from 'react';
import type { UseFormHandleSubmit } from 'react-hook-form';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';

import {
  type ChosenTodoFields,
  toChosenTodoCreateFormValues,
  toTodoCreation,
  toWrittenTodoFormValues,
} from '../apis/todo-create.mapper';
import { useCreatePastedTodos } from '../hooks/use-create-pasted-todos';
import { useFocusTodoTitle } from '../hooks/use-focus-todo-title';
import { useIsTitleScheduleHintShown } from '../hooks/use-is-title-schedule-hint-shown';
import {
  type TodoCreateFormValues,
  todoCreateFormSchema,
} from '../schemas/todo-create-form.schema';
import { formatTodoAddedMessage } from '../utils/todo-added-message.view-model';
import { hasTodoCreateDraftText } from '../utils/todo-create-draft';
import { TodoComposerChips } from './todo-composer-chips';

interface TodoCreateDraft {
  /** 초안이 없을 때의 빈 폼. 값이 이와 같아지면 초안을 지운다 */
  blankValues: TodoCreateFormValues;
  saveDraft: (values: TodoCreateFormValues) => void;
  clearDraft: () => void;
}

interface TodoCreateFormProps {
  defaultValues: TodoCreateFormValues;
  /** 닫은 뒤 다시 열면 이어 쓰는 창에만 있다. 값을 채워 연 창("하나 더 만들기"·링크)은 초안을 남기지 않는다 */
  draft?: TodoCreateDraft | null;
}

export function TodoCreateForm({ defaultValues, draft }: TodoCreateFormProps) {
  const sheet = useSheetRoute('/feed');
  const { t } = useTranslation('todo');
  const reportUnexpectedError = useReportUnexpectedError('todo');
  const toast = useAppToast();
  const router = useRouter();
  const [date] = useTodoSheetDateKey();
  const [{ copyTodoId }] = useRouteParams(todoCreateParamsSchema);
  const isCopy = copyTodoId != null;

  const form = useForm({
    resolver: zodResolver(todoCreateFormSchema),
    defaultValues,
  });
  const discardDraft = useFormDraftAutosave(form.subscribe, {
    initialValues: draft?.blankValues ?? defaultValues,
    saveDraft: draft?.saveDraft ?? noop,
    clearDraft: draft?.clearDraft ?? noop,
  });
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const [hasTouchedForm, setHasTouchedForm] = useState(false);

  const notifyTodosCreated = useNotifyTodosCreated();
  const findTitleSchedule = useFindTitleSchedule();
  const openRepeatPicker = useOpenTodoRepeatPicker();
  // 제목에 시각을 쓰면 나타나는 시간 칩이 자리 잡기 없이 바로 보이게 표기 설정을 미리 받는다
  usePrefetchQuery(useGetPreferenceQueryOptions());
  const focusTitle = useFocusTodoTitle(form.setFocus);
  const subTodoEntry = useSubTodoTitlesEntry(focusTitle);

  const writeTitleSchedule = (title: string) => {
    const { startDate, ignoredTitleTexts, titleSchedule } = form.getValues();
    const next = findTitleSchedule(title, { startDate, ignoredTexts: ignoredTitleTexts });
    if (!isEqual(next, titleSchedule)) {
      form.setValue('titleSchedule', next, { shouldDirty: true });
    }
  };

  const changeTitle = (title: string) => {
    form.setValue('title', title, { shouldDirty: true, shouldValidate: true });
    writeTitleSchedule(title);
  };

  const changeChosenFields = (next: ChosenTodoFields) => {
    form.setValues(toChosenTodoCreateFormValues(form.getValues(), next), { shouldDirty: true });
    // 값을 바꿨으니 막혔던 칩을 더 가리키지 않는다
    newTodo.clearRejection();
  };

  const isTitleScheduleHintShown = useIsTitleScheduleHintShown({
    isPrefilled: defaultValues.title !== '',
  });
  // 처음 안내는 키보드 없이 띄운다. 키보드 뒤로 잘리거나 첫 탭을 빼앗지 않게 하려는 것이다
  const shouldFocusTitleOnOpen = !isTitleScheduleHintShown;

  // 닫는 동안에도 불려 토스트가 닫히는 시트가 아니라 아래 화면에 뜬다
  const finishCreated = (todos: readonly Todo[]) => {
    discardDraft();
    sheet.close();
    notifyTodosCreated(todos);
  };

  const pastedTodos = useCreatePastedTodos({
    getValues: () => form.getValues(),
    isCopy,
    onCreated: finishCreated,
    onKeptAsOne: focusTitle,
  });

  const reopenRepeatPicker = async () => {
    const written = toWrittenTodoFormValues(form.getValues());
    const next = await openRepeatPicker(written, { onFocusReturn: subTodoEntry.returnFocus });
    if (next != null) {
      changeChosenFields({ ...written, ...TodoSchedulePolicy.withRepeat(written, next) });
    }
  };

  const newTodo = useSaveNewTodo(form.handleSubmit, {
    isCopy,
    onCreated: (todo) => finishCreated([todo]),
    onRepeatRejected: () => {
      reopenRepeatPicker().catch(reportUnexpectedError);
    },
  });
  // isSubmitting은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 할 일을 하나 더 만든다
  const handleSavePress = useSingleTap(newTodo.save);

  // 저장 중이거나 저장해 닫히는 중에는 아무 일도 하지 않는다. 시트를 닫으면 저장 결과를 볼 수 없다
  const handleTitleSubmit = (title: string, isSubmitLocked: boolean) => {
    if (isSubmitLocked) {
      return;
    }
    if (title.trim().length === 0) {
      sheet.close();

      return;
    }
    handleSavePress();
  };

  // 쓰던 글은 초안으로 남아 있다. 연 때와 달라진 것이 없으면 알리지 않는다
  const handleCloseStart = () => {
    const values = form.getValues();
    if (
      draft == null ||
      // 저장하는 중에 닫으면 저장 결과가 알리고, 만들었으면 이어 쓸 글이 없다
      newTodo.isSavingOrCreated ||
      pastedTodos.isCreated ||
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
    <TodoComposerBottomSheet
      testID="todo-add-sheet"
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onOpenStart={() => {
        if (shouldFocusTitleOnOpen) {
          form.setFocus('title');
        }
      }}
      onCloseStart={handleCloseStart}
      onTouchStart={() => setHasTouchedForm(true)}
      title={
        <>
          {/* 안내가 앉는 자리는 본문 간격에 들지 않게 묶어 띄운다 */}
          <Box className="absolute inset-x-0 top-0">
            <TodoCreateForm.TitleScheduleHint
              isEnabled={isTitleScheduleHintShown && !isTitleFocused}
              isDismissed={isTitleScheduleHintShown && hasTouchedForm}
            />
          </Box>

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
                      writeTitleSchedule(title);
                    }}
                    onPastedLines={(text) => {
                      pastedTodos.offer(text).catch(reportUnexpectedError);
                    }}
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
        </>
      }
      chips={
        <Watch
          control={form.control}
          compute={getChipValues}
          render={({ value, titleSchedule }) => (
            <TodoComposerChips
              value={value}
              titleSchedule={titleSchedule}
              rejectedField={newTodo.rejectedField}
              onChange={changeChosenFields}
              onFocusReturn={subTodoEntry.returnFocus}
              onSubTodosPress={subTodoEntry.open}
            />
          )}
        />
      }
      subTodos={
        <Watch
          control={form.control}
          name="subTodoTitles"
          render={(subTodoTitles) =>
            (subTodoEntry.isOpened || subTodoTitles.length > 0) && (
              <SubTodoTitlesInput
                ref={subTodoEntry.inputRef}
                value={subTodoTitles}
                onChange={(titles) => form.setValue('subTodoTitles', titles, { shouldDirty: true })}
                onLeave={subTodoEntry.close}
              />
            )
          }
        />
      }
      save={
        <>
          <Controller
            control={form.control}
            name="title"
            render={({ field }) => (
              <DictationButton
                testID="todo-add-dictation"
                // 저장과 같은 크기라 첫 글자를 칠 때 칩 줄의 폭이 바뀌지 않는다
                className="size-11"
                shouldHideWhenFilled
                value={field.value}
                onChange={(title) =>
                  changeTitle(truncateGraphemes(title, TODO_LIMITS.TITLE_MAX_LENGTH))
                }
              />
            )}
          />
          <Watch
            control={form.control}
            name="title"
            compute={(title) => title.trim() === ''}
            render={(isBlank) =>
              !isBlank && (
                <FormState
                  control={form.control}
                  render={({ isValid, isSubmitting, isSubmitSuccessful }) => {
                    const isSaving = isSubmitting || isSubmitSuccessful || pastedTodos.isCreated;

                    return (
                      <TodoComposerSubmitButton
                        isDisabled={!isValid}
                        isSubmitting={isSaving}
                        onPress={() => handleSavePress()}
                        testID="todo-add-submit"
                      />
                    );
                  }}
                />
              )
            }
          />
        </>
      }
    />
  );
}

/** 칩 줄이 보는 값. 이 값이 같으면 글자를 쳐도 칩을 다시 그리지 않는다 */
function getChipValues(values: TodoCreateFormValues) {
  const { title: _title, ...value } = toWrittenTodoFormValues(values);

  return {
    value,
    titleSchedule:
      values.titleSchedule == null
        ? null
        : pick(values.titleSchedule, ['startDate', 'scheduledTime', 'repeat']),
  };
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

interface UseSaveNewTodoOptions {
  isCopy: boolean;
  onCreated: (todo: Todo) => void;
  /** 서버가 반복 규칙을 받지 않았다 */
  onRepeatRejected: () => void;
}

/** 폼에 쓴 값으로 할 일 하나를 만든다. 반복이 있으면 첫 회차가 생긴 날을 알린다 */
function useSaveNewTodo(
  handleSubmit: UseFormHandleSubmit<TodoCreateFormValues>,
  { isCopy, onCreated, onRepeatRejected }: UseSaveNewTodoOptions,
) {
  const createTodo = useMutation(useCreateTodoMutationOptions());
  const createRecurringTodo = useMutation(useCreateRecurringTodoMutationOptions());

  // 실패는 여기서 받지 않는다. RHF가 실패로 알아야 isSubmitSuccessful이 꺼진 채 남아 다시 보낼 수 있다
  const submit = handleSubmit(async (formValues) => {
    const { values, subTodoTitles, composition } = toTodoCreation(formValues, { isCopy });
    const { repeat } = values;
    if (repeat == null) {
      onCreated(await createTodo.mutateAsync({ values, subTodoTitles, composition }));

      return;
    }
    const { todo } = await createRecurringTodo.mutateAsync({
      values: { ...values, repeat },
      subTodoTitles,
      composition,
    });
    onCreated(todo);
  });

  return {
    /** 안내는 mutation 토스트가 맡고 시트와 입력값은 그대로 남긴다. 루트 overlay에서는 경계로 보내면 앱 전체가 내려간다 */
    save: () => {
      submit().catch((error: unknown) => {
        if (isRepeatRuleRejected(error)) {
          onRepeatRejected();
        }
      });
    },
    /** 저장하는 중이거나 이미 만들었다 */
    isSavingOrCreated:
      createTodo.isPending ||
      createRecurringTodo.isPending ||
      createTodo.isSuccess ||
      createRecurringTodo.isSuccess,
    /** 서버가 받지 않은 칸 */
    rejectedField: findRejectedTodoField(createTodo.error ?? createRecurringTodo.error),
    clearRejection: () => {
      if (createTodo.isError) {
        createTodo.reset();
      }
      if (createRecurringTodo.isError) {
        createRecurringTodo.reset();
      }
    },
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
      // 커서는 시트가 키보드를 내린 뒤 여기서 한 번만 준다. 그 전에 주면 두 번째 focus가 무시돼 키보드가 내려간 채 남는다
      requestAnimationFrame(() => inputRef.current?.focusNewRow());
    },
  };
}

type TodoCreateFormTitleScheduleHintProps = Pick<
  ComponentProps<typeof CoachmarkPopover>,
  'isEnabled' | 'isDismissed'
>;

/** 제목에 쓴 날짜·시각·반복을 읽는다는 안내. 폼 맨 위에 높이 없이 놓여 말풍선이 시트 위 빈 자리에 뜨고 제목 칸과 칩을 가리지 않는다 */
function TodoCreateFormTitleScheduleHint(props: TodoCreateFormTitleScheduleHintProps) {
  const { t } = useTranslation('todo');

  return (
    <CoachmarkPopover
      kind="todo-title-schedule"
      title={t('coach.titleSchedule.title')}
      description={t('coach.titleSchedule.description')}
      Icon={CalendarIcon}
      placement="top"
      align="start"
      isPassThrough
      {...props}
    >
      {/* 자리를 차지하지 않아 폼 간격이 그대로다. Android가 빈 View를 합치면 말풍선이 자리를 잴 수 없다 */}
      <Box
        collapsable={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="absolute inset-x-0 top-0"
      />
    </CoachmarkPopover>
  );
}
TodoCreateForm.TitleScheduleHint = TodoCreateFormTitleScheduleHint;
