import { DAY_MS } from '@src/shared/constants/time-units';
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import { compact, last, uniq, uniqBy } from 'es-toolkit';
import { match } from 'ts-pattern';

import {
  DailyCompletionsPolicy,
  type DailyCompletionsResult,
} from '../domains/daily-completions.model';
import { type TodoDeletionTarget, TodoDeletionPolicy } from '../domains/todo-deletion.model';
import { type TodoListResult, TodoListPolicy } from '../domains/todo-list.model';
import type { TodoSearchPage } from '../domains/todo-search.model';
import { TodoPolicy } from '../domains/todo.model';
import { todoDateQueryKeySchema } from '../schemas/todo-query-key.schema';
import {
  removeTodoFromSearches,
  removeTodoPage,
  syncDailyCompletionWithList,
  updateCachedTodoEverywhere,
} from './todo-cache';
import { TODO_QUERY_KEYS } from './todo-query-keys';

/** 받은 때를 이만큼 앞당겨 낡은 값으로 둔다. 앱 기본 신선도(5분)보다 길면 된다 */
const HELD_DATA_AGE_MS = DAY_MS;

type TodoTarget = Extract<TodoDeletionTarget, { kind: 'todo' }>;
type SubTodoTarget = Extract<TodoDeletionTarget, { kind: 'sub-todo' }>;

/** 지우기로 한 것을 받아 둔 모든 조회에서 뺀다. `restore`는 뺀 자리에 다시 넣는다 */
export function hideDeletionTarget(queryClient: QueryClient, target: TodoDeletionTarget) {
  return match(target)
    .with({ kind: 'todo' }, (todoTarget) => hideTodos(queryClient, todoTarget))
    .with({ kind: 'sub-todo' }, (subTodoTarget) => hideSubTodo(queryClient, subTodoTarget))
    .exhaustive();
}

/** 하위 할 일은 달력 숫자에 들지 않아 그 할 일만 고친다 */
function hideSubTodo(queryClient: QueryClient, { todo, subTodo }: SubTodoTarget) {
  const removed = TodoPolicy.findSubTodoSnapshot(todo, subTodo.id);
  const changedListKeys = updateCachedTodoEverywhere(queryClient, { todoId: todo.id }, (old) =>
    TodoPolicy.withSubTodoRemoved(old, subTodo.id),
  );
  ageHeldData(queryClient, changedListKeys);

  return {
    removedTodos: [],
    restore: () => {
      if (removed != null) {
        updateCachedTodoEverywhere(queryClient, { todoId: todo.id }, (old) =>
          TodoPolicy.withSubTodoRestored(old, removed),
        );
      }
    },
  };
}

function hideTodos(queryClient: QueryClient, target: TodoTarget) {
  const lists = queryClient.getQueriesData<TodoListResult>({ queryKey: TODO_QUERY_KEYS.lists() });
  const searches = queryClient.getQueriesData<InfiniteData<TodoSearchPage>>({
    queryKey: TODO_QUERY_KEYS.searches(),
  });
  const cachedTodos = [
    target.todo,
    ...lists.flatMap(([, list]) => list?.todos ?? []),
    ...searches.flatMap(([, data]) => data?.pages.flatMap((page) => page.items) ?? []),
  ];
  const removedTodos = uniqBy(
    cachedTodos.filter((todo) => TodoDeletionPolicy.isDeleted(target, todo)),
    (todo) => todo.id,
  );
  const removedRows = lists.flatMap(([queryKey, list]) =>
    (list?.todos ?? []).flatMap((todo, index) =>
      TodoDeletionPolicy.isDeleted(target, todo) ? [{ queryKey, todo, index }] : [],
    ),
  );
  const changedListKeys = uniq(removedRows.map(({ queryKey }) => queryKey));

  for (const queryKey of changedListKeys) {
    queryClient.setQueryData<TodoListResult>(
      queryKey,
      (old) => old && TodoListPolicy.withoutDeletedTodos(old, [target]),
    );
  }
  for (const { id: todoId } of removedTodos) {
    removeTodoFromSearches(queryClient, { todoId });
    removeTodoPage(queryClient, { todoId });
  }
  for (const queryKey of [TODO_QUERY_KEYS.completionMonths(), TODO_QUERY_KEYS.completionYears()]) {
    queryClient.setQueriesData<DailyCompletionsResult>(
      { queryKey },
      (old) =>
        old && DailyCompletionsPolicy.withoutDeletedTodos(old, [{ ...target, removedTodos }]),
    );
  }
  // 받아 둔 목록이 있는 날은 남은 할 일로 다시 센다
  syncDailyCompletions(queryClient, changedListKeys);
  const monthKeys = queryClient
    .getQueriesData({ queryKey: TODO_QUERY_KEYS.completionMonths() })
    .map(([queryKey]) => queryKey);
  ageHeldData(queryClient, [...changedListKeys, ...monthKeys]);

  return {
    removedTodos,
    restore: () => {
      for (const { queryKey, todo, index } of removedRows) {
        queryClient.setQueryData<TodoListResult>(
          queryKey,
          (old) => old && TodoListPolicy.withTodoRestored(old, { todo, index }),
        );
      }
      syncDailyCompletions(queryClient, changedListKeys);
    },
  };
}

function syncDailyCompletions(queryClient: QueryClient, listKeys: readonly QueryKey[]) {
  const dates = compact(
    listKeys.map((queryKey) => todoDateQueryKeySchema.safeParse(last(queryKey)).data?.date),
  );
  for (const date of dates) {
    syncDailyCompletionWithList(queryClient, { date });
  }
}

/** 보내기 전에 앱이 꺼지면 지운 것이 서버에 남는다. 기기에 남은 조회를 다음에 열 때 다시 받도록 낡은 값으로 적는다 */
function ageHeldData(queryClient: QueryClient, queryKeys: readonly QueryKey[]) {
  for (const queryKey of queryKeys) {
    const updatedAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt;
    if (updatedAt != null) {
      queryClient.setQueryData<unknown>(queryKey, (old: unknown) => old, {
        updatedAt: updatedAt - HELD_DATA_AGE_MS,
      });
    }
  }
}
