import type { DateKey } from '@src/shared/date/date-key';
import { useReorderableList } from '@src/shared/hooks/use-reorderable-list';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { NestedReorderableList } from 'react-native-reorderable-list';

import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { Todo } from '../domains/todo.model';
import { useReorderSubTodosMutationOptions } from '../queries/sub-todo.mutations';
import { LIFTED_ROW_ANIMATIONS } from '../utils/todo-row.geometry';
import { SubTodoRow } from './sub-todo-row';

interface SubTodosProps {
  todo: Todo;
  /** 보고 있는 날짜 */
  date: DateKey;
}

/** 펼친 할 일의 하위 할 일. 펼칠 때만 그려 접힌 줄은 저장과 끌기를 준비하지 않는다 */
export function SubTodos({ todo, date }: SubTodosProps) {
  const router = useRouter();
  const push = useSingleTap(router.push);
  const reorderSubTodos = useMutation(useReorderSubTodosMutationOptions());
  const { moveItem, ...reorderableList } = useReorderableList({
    items: todo.subTodos,
    isPending: reorderSubTodos.isPending,
    error: reorderSubTodos.error,
    getItemId: (subTodo) => subTodo.id,
    isOptimistic: (subTodo) => SubTodoPolicy.isOptimisticSubTodo(subTodo),
    onReorder: ({ items: reorderedSubTodos }) => {
      reorderSubTodos.mutate({
        todoId: todo.id,
        subTodoIds: reorderedSubTodos.map((subTodo) => subTodo.id),
        date,
      });
    },
  });
  const canAddSubTodo = SubTodoPolicy.canAddSubTodo(todo.subTodos);
  const lastIndex = todo.subTodos.length - 1;
  const lastDoneIndex = reorderableList.data.findLastIndex((subTodo) => subTodo.completed);

  const openSubTodoCreate = () =>
    push({ pathname: '/todo/[todoId]/sub-todos/new', params: { todoId: todo.id, date } });

  return (
    <>
      <NestedReorderableList
        {...reorderableList}
        // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
        strictMode
        shouldUpdateActiveItem
        scrollEnabled={false}
        cellAnimations={LIFTED_ROW_ANIMATIONS}
        keyExtractor={(subTodo) => String(subTodo.id)}
        renderItem={({ item, index }) => (
          <SubTodoRow
            todo={todo}
            subTodo={item}
            date={date}
            isFirst={index === 0}
            isLast={index === lastIndex}
            hasMore={canAddSubTodo || index < lastIndex}
            hasDoneBelow={index < lastDoneIndex}
            onMove={moveItem}
          />
        )}
      />
      {canAddSubTodo && <SubTodoRow.Add onPress={openSubTodoCreate} />}
    </>
  );
}
