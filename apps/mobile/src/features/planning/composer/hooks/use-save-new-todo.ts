import { isRepeatRuleRejected } from '@src/features/planning/todo/domains/todo-series.error';
import { findRejectedTodoField } from '@src/features/planning/todo/domains/todo.error';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useCreateRecurringTodoMutationOptions } from '@src/features/planning/todo/queries/todo-series.mutations';
import { useCreateTodoMutationOptions } from '@src/features/planning/todo/queries/todo.mutations';
import { useMutation } from '@tanstack/react-query';
import type { UseFormHandleSubmit } from 'react-hook-form';

import { toTodoCreation } from '../apis/todo-create.mapper';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';

interface UseSaveNewTodoOptions {
  isCopy: boolean;
  onCreated: (todo: Todo) => void;
  /** 서버가 반복 규칙을 받지 않았다 */
  onRepeatRejected: () => void;
}

/** 폼에 쓴 값으로 할 일 하나를 만든다. 반복이 있으면 첫 회차가 생긴 날을 알린다 */
export function useSaveNewTodo(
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
