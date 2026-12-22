import { TodoListPolicy } from '@src/features/planning/todo/domains/todo-list.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import {
  useGetTodoDetailsQueryOptions,
  useGetTodosByDateQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';

/**
 * "하나 더 만들기"가 가져올 할 일. 메뉴를 연 날의 목록에 있으면 기다리지 않고 쓰고, 없으면 상세로 받는다.
 * 받는 동안은 undefined이고 볼 수 없는 할 일은 오류 경계가 안내한다
 */
export function useSuspenseCopySourceTodo(todoId: number): Todo | undefined {
  const [date] = useTodoSheetDateKey();
  const { data: todosByDate } = useSuspenseQuery(useGetTodosByDateQueryOptions({ date }));
  const listedTodo = TodoListPolicy.findTodo(todosByDate, todoId);
  const { data: todoDetails } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    enabled: listedTodo == null,
    throwOnError: true,
  });

  return listedTodo ?? todoDetails?.todo;
}
