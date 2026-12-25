import { TODO_UPDATE_SCOPES } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { toTodoFormValues } from '@src/features/planning/todo/apis/todo.mapper';
import { TodoComposerBottomSheet } from '@src/features/planning/todo/components/todo-composer-bottom-sheet';
import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import type { TodoScheduleChipsValue } from '@src/features/planning/todo/components/todo-schedule-chips';
import { TodoScopeSelect } from '@src/features/planning/todo/components/todo-scope-select';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import type { TodoUpdateScope } from '@src/features/planning/todo/domains/todo-repeat.model';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import { isRepeatRuleRejected } from '@src/features/planning/todo/domains/todo-series.error';
import { findRejectedTodoField } from '@src/features/planning/todo/domains/todo.error';
import { type Todo, TodoPolicy } from '@src/features/planning/todo/domains/todo.model';
import { useOpenTodoRepeatPicker } from '@src/features/planning/todo/hooks/use-open-todo-repeat-picker';
import { useSuspenseSheetTodo } from '@src/features/planning/todo/hooks/use-suspense-sheet-todo';
import { useUpdateTodoMutationOptions } from '@src/features/planning/todo/queries/todo.mutations';
import { todoComposerFormSchema } from '@src/features/planning/todo/schemas/todo-form.schema';
import { SERVER_VALUES_RESET_OPTIONS } from '@src/shared/constants/server-values-reset-options';
import type { DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useOpenSheet, useSheetRoute } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match } from 'ts-pattern';

import { createTodoChange, TodoChangePolicy } from '../domains/todo-change.model';
import { useFocusTodoTitle } from '../hooks/use-focus-todo-title';
import { setTodoComposerChipFields, TodoComposerChips } from './todo-composer-chips';
import { TodoFormSheetBoundary } from './todo-form-sheet-boundary';

type EditScopeChoice =
  | { kind: 'unscoped' }
  | { kind: 'scoped'; scope: TodoUpdateScope }
  | { kind: 'cancelled' };

// 회차 규칙을 바꾸면 서버가 이후 할 일까지로만 받는다(TODO_0845)
const FOLLOWING_ONLY_SCOPES = ['THIS_AND_FOLLOWING'] as const satisfies readonly TodoUpdateScope[];

export function TodoEditBottomSheet() {
  return (
    <TodoFormSheetBoundary>
      <TodoEditBottomSheet.Form />
    </TodoFormSheetBoundary>
  );
}

function TodoEditBottomSheetForm() {
  const sheet = useSheetRoute('/feed');
  const todo = useSuspenseSheetTodo({ onMissing: () => sheet.exit() });

  if (todo == null) {
    return null;
  }

  return (
    <TodoEditForm
      todo={todo}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
    />
  );
}
TodoEditBottomSheet.Form = TodoEditBottomSheetForm;

interface TodoEditFormProps {
  todo: Todo;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onClose: () => void;
}

function TodoEditForm({ todo, isOpen, onOpenChange, onClose }: TodoEditFormProps) {
  const { timezone } = useDateFormatContext();
  const openSheet = useOpenSheet();
  const reportUnexpectedError = useReportUnexpectedError('todo');

  // 다시 받은 할 일로 비교 기준을 맞춘다. 고치지 않은 칸은 새 값을 보이고 고치던 칸은 남아 고친 칸만 보낸다
  const savedValues = toTodoFormValues(todo, timezone);
  const canChangeRepeat = TodoPolicy.canChangeRepeat(todo);

  const form = useForm({
    resolver: zodResolver(todoComposerFormSchema),
    values: savedValues,
    resetOptions: SERVER_VALUES_RESET_OPTIONS,
  });
  const updateTodo = useMutation(useUpdateTodoMutationOptions());
  const focusTitle = useFocusTodoTitle(form.setFocus);
  const openRepeatPicker = useOpenTodoRepeatPicker();

  const changeChosenFields = (next: TodoScheduleChipsValue) => {
    setTodoComposerChipFields(form.setValue, next);
    // 값을 바꿨으니 막혔던 칩을 더 가리키지 않는다
    if (updateTodo.isError) {
      updateTodo.reset();
    }
  };

  const reopenRepeatPicker = async () => {
    const values = form.getValues();
    const next = await openRepeatPicker(values, { onCloseStart: focusTitle });
    if (next != null) {
      changeChosenFields({ ...values, ...TodoSchedulePolicy.withRepeat(values, next) });
    }
  };

  // 입력 시트 안에서 내용을 갈아 끼우면 키보드가 내려가는 동안 높이가 튀어 떠 있는 시트로 묻는다
  const selectEditScope = async (
    date: DateKey,
    scopes: readonly TodoUpdateScope[],
  ): Promise<EditScopeChoice> => {
    let isPicked = false;
    const scope = await openSheet<TodoUpdateScope>(
      (close) => (
        <TodoScopeSelect
          action="edit"
          date={date}
          scopes={scopes}
          onChange={(selected) => {
            isPicked = true;
            close(selected);
          }}
          onBack={() => close()}
        />
      ),
      {
        // 고르면 이 창도 곧 닫힌다. 취소했을 때만 커서를 돌려 키보드가 튀어 오르지 않게 한다
        onCloseStart: () => {
          if (!isPicked) {
            focusTitle();
          }
        },
      },
    );
    return scope == null ? { kind: 'cancelled' } : { kind: 'scoped', scope };
  };

  // 실패는 여기서 받지 않고 호출부가 받는다. 안내는 mutation 토스트가 맡고 시트와 입력값은 그대로 남긴다
  const submitTodo = form.handleSubmit(async (values) => {
    const changes = createTodoChange({ edited: values, saved: savedValues });
    if (!TodoChangePolicy.hasTodoUpdateChanges(changes)) {
      onClose();

      return;
    }
    const choice = await match(
      TodoChangePolicy.getEditScopeRule(changes, TodoPolicy.hasRepeatRule(todo)),
    )
      .returnType<Promise<EditScopeChoice>>()
      .with('unscoped', async () => ({ kind: 'unscoped' }))
      .with('thisOnly', async () => ({ kind: 'scoped', scope: 'THIS_ONLY' }))
      .with('anyScope', () => selectEditScope(todo.startDate, TODO_UPDATE_SCOPES))
      .with('followingOnly', () => selectEditScope(todo.startDate, FOLLOWING_ONLY_SCOPES))
      .exhaustive();
    if (choice.kind === 'cancelled') {
      return;
    }
    await updateTodo.mutateAsync(
      {
        todoId: todo.id,
        fields: changes.fields,
        options: {
          ...(choice.kind === 'scoped' && { scope: choice.scope }),
          // oxlint-disable-next-line aido/no-strict-nullish -- repeat null은 반복 끝내기라 보낸다
          ...(changes.repeat !== undefined && { repeat: changes.repeat }),
        },
      },
      { onSuccess: onClose },
    );
  });

  // isSubmitting은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 범위를 또 묻고 한 번 더 보낸다
  const handleSavePress = useSingleTap(() => {
    submitTodo().catch((error: unknown) => {
      // 루트 overlay에서는 경계로 보내면 앱 전체가 내려간다
      if (isRepeatRuleRejected(error)) {
        reopenRepeatPicker().catch(reportUnexpectedError);
      }
    });
  });

  // 저장 중에는 아무 일도 하지 않는다. 시트를 닫으면 저장 결과를 볼 수 없다. 빈 제목은 저장 대신 닫는다
  const handleTitleSubmit = (title: string, isSubmitting: boolean) => {
    if (isSubmitting) {
      return;
    }
    if (title.trim() === '') {
      onClose();

      return;
    }
    handleSavePress();
  };

  return (
    <TodoComposerBottomSheet
      testID="todo-add-sheet"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onOpenStart={() => form.setFocus('title')}
      title={
        <Controller
          control={form.control}
          name="title"
          render={({ field, formState: { isSubmitting } }) => (
            <TodoTitleInput
              ref={field.ref}
              value={field.value}
              onChange={field.onChange}
              onSubmitEditing={() => handleTitleSubmit(field.value, isSubmitting)}
            />
          )}
        />
      }
      chips={
        <Watch
          control={form.control}
          compute={({ title: _title, ...value }) => value}
          render={(value) => (
            <TodoComposerChips
              value={value}
              rejectedField={findRejectedTodoField(updateTodo.error)}
              onChange={changeChosenFields}
              onPickerCloseStart={focusTitle}
              isSeriesOccurrence={TodoPolicy.isRecurringTodo(todo)}
              canChangeRepeat={canChangeRepeat}
            />
          )}
        />
      }
      save={
        <FormState
          control={form.control}
          render={({ isValid, isSubmitting }) => (
            <TodoComposerSubmitButton
              isDisabled={!isValid || isSubmitting}
              isSubmitting={isSubmitting}
              onPress={() => handleSavePress()}
            />
          )}
        />
      }
    />
  );
}
