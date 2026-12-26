import { useTodoApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { useTrack } from '@src/shared/analytics';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { t } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import type { TodoScheduleMoveResult } from '../domains/todo-schedule.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import type { TodoSchedulesChange } from '../schemas/todo-request.schema';
import { findCachedTodo, moveCachedTodos, settleTodoBatchWrite } from './todo-cache';
import { TODO_MUTATION_KEYS } from './todo-mutation-keys';

export interface UpdateTodoSchedulesVariables {
  moves: readonly {
    /** 옮기기 전 값. 되돌릴 때 이 일정을 다시 보낸다 */
    readonly before: Todo;
    readonly after: Todo;
  }[];
}

export type TodoMove = UpdateTodoSchedulesVariables['moves'][number];

export interface TodoMovesResult {
  /** 실제로 옮긴 것. 되돌릴 때 이대로 넘긴다 */
  moved: UpdateTodoSchedulesVariables['moves'];
  skipped: TodoScheduleMoveResult['skipped'];
}

function toSchedulesChange(todos: readonly Todo[], timezone: string): TodoSchedulesChange {
  return {
    items: todos.map((todo) => ({
      todoId: todo.id,
      startDate: todo.startDate,
      endDate: todo.endDate,
      scheduledTime: TodoPolicy.findLocalTime(todo, timezone),
    })),
  };
}

/** 여러 할 일의 일정을 요청 하나로 옮긴다. 그사이 지워 못 옮긴 할 일은 까닭과 함께 돌려준다 */
export function useUpdateTodoSchedulesMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const { timezone } = useDateFormatContext();

  return mutationOptions({
    // 오프라인에 멈춰 두면 한참 뒤 연결되는 순간 날짜가 바뀐다. 바로 실패해 안내한다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.batchSchedule(),
    mutationFn: async ({ moves }: UpdateTodoSchedulesVariables): Promise<TodoMovesResult> => {
      const { movedTodoIds, skipped } = unwrap(
        await todoApi.updateTodoSchedules(
          toSchedulesChange(
            moves.map(({ after }) => after),
            timezone,
          ),
        ),
      );
      return { moved: moves.filter(({ after }) => movedTodoIds.includes(after.id)), skipped };
    },
    onSuccess: ({ moved }) => {
      moveCachedTodos(
        queryClient,
        moved.map(({ after }) => after),
      );
    },
    // 옮긴 자리의 순서와 옮기지 못한 까닭은 서버만 안다
    onSettled: (_result, error) => {
      if (error == null) {
        settleTodoBatchWrite(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.scheduleUpdateFailed' } },
  });
}

/** 여러 개를 옮긴 토스트의 되돌리기. 그사이 다시 고친 할 일은 그 값이 더 새 뜻이라 덮지 않는다 */
export function useRestoreTodoSchedulesMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const { trackEvent } = useTrack();
  const { timezone } = useDateFormatContext();

  /** 옮긴 뒤 바꾼 제목과 완료는 지키고 일정만 되돌린다. 다시 고쳤으면 null이다 */
  const findRestoredTodo = ({ before, after }: TodoMove): Todo | null => {
    const current =
      findCachedTodo(queryClient, { date: after.startDate, todoId: after.id }) ?? after;
    return TodoPolicy.canRestoreSchedule(current, { moved: after, timezone })
      ? TodoPolicy.withScheduleRestored(current, { before })
      : null;
  };

  return mutationOptions({
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.batchSchedule(),
    mutationFn: async ({ moves }: UpdateTodoSchedulesVariables): Promise<Todo[]> => {
      const restorable = moves.flatMap((move) => findRestoredTodo(move) ?? []);
      if (restorable.length === 0) {
        return [];
      }
      const { movedTodoIds } = unwrap(
        await todoApi.updateTodoSchedules(toSchedulesChange(restorable, timezone)),
      );
      return restorable.filter((todo) => movedTodoIds.includes(todo.id));
    },
    onSuccess: (restored) => {
      if (restored.length === 0) {
        toast.toast(t('todo:toast.moveUndoOutdated'));
        return;
      }
      moveCachedTodos(queryClient, restored);
      trackEvent('todo_undo_completed', { kind: 'reschedule', todo_count: restored.length });
    },
    onSettled: (_restored, error) => {
      if (error == null) {
        settleTodoBatchWrite(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.scheduleRestoreFailed' } },
  });
}
