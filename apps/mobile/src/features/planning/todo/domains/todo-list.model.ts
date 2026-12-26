import type { TodoCategory } from '@src/features/planning/category/domains/todo-category.model';
import type { DateKey } from '@src/shared/date/date-key';
import { compact, groupBy, keyBy, partition } from 'es-toolkit';
import { z } from 'zod';

import { type TodoDeletionTarget, TodoDeletionPolicy } from './todo-deletion.model';
import { type Todo, TodoPolicy, todoSchema } from './todo.model';

// 하루(또는 기간)의 할 일 목록. hasNext면 서버 한도에서 잘려 목록만으로 그날을 다 알 수 없다
export const todoListResultSchema = z.object({
  todos: z.array(todoSchema),
  hasNext: z.boolean(),
  nextCursor: z.int().nullable(),
});
export type TodoListResult = z.infer<typeof todoListResultSchema>;

export interface TodoCategoryGroup<TCategory> {
  category: TCategory;
  todos: Todo[];
}

/** 벽시계로 본 지금. 시각은 어디서든 그 시각이라 벽시계로 비교한다 */
interface WallClockNow {
  dateKey: DateKey;
  time: string;
  timezone: string;
}

/** 되돌릴 할 일과 그 할 일이 있던 자리 */
interface RemovedTodo {
  todo: Todo;
  index: number;
}

function groupTodosByCategoryId(todos: readonly Todo[]) {
  return groupBy(todos, (todo) => todo.category.id);
}

export const TodoListPolicy = {
  // 목록에서 사라졌으면(삭제·다른 날짜) null
  findTodo(list: TodoListResult, todoId: number): Todo | null {
    return list.todos.find((todo) => todo.id === todoId) ?? null;
  },

  // 여러 날 할 일은 시작일 목록만 낙관적으로 바뀌어 방금 끝낸 것은 완료로 본다. 다 읽지 못한 날은 남은 할 일을 몰라 아니다
  isLastOpenTodo(list: TodoListResult, completedTodoId: number): boolean {
    return (
      !list.hasNext &&
      list.todos.some((todo) => todo.id === completedTodoId) &&
      list.todos.every((todo) => todo.id === completedTodoId || todo.completed)
    );
  },

  getCarryOverTodos(list: TodoListResult, todayKey: DateKey): Todo[] {
    return list.todos.filter((todo) => TodoPolicy.isCarryOver(todo, todayKey));
  },

  // 완료 전이고 시간이 있으며 아직 지나지 않은 할 일이 있는가
  hasUpcomingTimedTodo(list: TodoListResult, now: WallClockNow): boolean {
    return list.todos.some((todo) => {
      const localTime = TodoPolicy.findLocalTime(todo, now.timezone);
      return (
        !todo.completed &&
        localTime != null &&
        (todo.startDate > now.dateKey || (todo.startDate === now.dateKey && localTime > now.time))
      );
    });
  },

  // 친구의 카테고리 목록은 받지 않아 할 일이 가진 카테고리로 묶는다. 할 일이 있는 카테고리만 나온다
  groupByCategory(list: TodoListResult): TodoCategoryGroup<Todo['category']>[] {
    return Object.values(groupTodosByCategoryId(list.todos)).flatMap((todos) => {
      const [first] = todos;
      return first == null ? [] : [{ category: first.category, todos }];
    });
  },

  // 내 카테고리 순서대로 묶는다. 할 일이 없는 카테고리도 빈 묶음으로 남아 그 카테고리에 바로 더할 수 있다
  groupByCategories<TCategory extends TodoCategory>(
    list: TodoListResult,
    categories: readonly TCategory[],
  ): TodoCategoryGroup<TCategory>[] {
    const grouped = groupTodosByCategoryId(list.todos);
    return categories.map((category) => ({ category, todos: grouped[category.id] ?? [] }));
  },

  withTodoAdded(list: TodoListResult, todo: Todo): TodoListResult {
    return { ...list, todos: [...list.todos, todo] };
  },

  withTodoRemoved(list: TodoListResult, todoId: number): TodoListResult {
    return { ...list, todos: list.todos.filter((todo) => todo.id !== todoId) };
  },

  withoutDeletedTodos(
    list: TodoListResult,
    deletions: readonly TodoDeletionTarget[],
  ): TodoListResult {
    return { ...list, todos: TodoDeletionPolicy.withoutDeleted(deletions, list.todos) };
  },

  withTodoUpdated(
    list: TodoListResult,
    todoId: number,
    update: (todo: Todo) => Todo,
  ): TodoListResult {
    return { ...list, todos: list.todos.map((todo) => (todo.id === todoId ? update(todo) : todo)) };
  },

  // 받은 할 일들이 차지하던 자리에 받은 순서대로 놓는다. 다른 카테고리와 그 사이 더한 할 일은 자리를 지킨다
  withTodosOrdered(list: TodoListResult, todoIds: readonly number[]): TodoListResult {
    const ordered = compact(todoIds.map((todoId) => this.findTodo(list, todoId)));
    const orderedIds = new Set(ordered.map((todo) => todo.id));
    const next = ordered.values();
    return {
      ...list,
      todos: list.todos.map((todo) =>
        orderedIds.has(todo.id) ? (next.next().value ?? todo) : todo,
      ),
    };
  },

  // 일정이 바뀐 할 일을 그 날짜 목록에 맞춘다. 새로 온 할 일은 먼저 만든 것이라 대개 앞이고, 정확한 순서는 서버가 준다
  withTodosMoved(
    list: TodoListResult,
    { date, movedTodos }: { date: DateKey; movedTodos: readonly Todo[] },
  ): TodoListResult {
    const [staying, leaving] = partition(movedTodos, (todo) => TodoPolicy.isTodoOnDate(todo, date));
    const arriving = staying.filter((todo) => this.findTodo(list, todo.id) == null);
    const leavingIds = new Set(leaving.map((todo) => todo.id));
    const stayingById = keyBy(staying, (todo) => todo.id);
    return {
      ...list,
      todos: [
        ...arriving,
        ...list.todos
          .filter((todo) => !leavingIds.has(todo.id))
          .map((todo) => stayingById[todo.id] ?? todo),
      ],
    };
  },

  // 그 할 일 하나만 되돌린다. 아직 목록에 있으면 값만, 빠졌으면 원래 자리에 넣어 같은 날짜의 다른 변경은 지킨다
  withTodoRestored(list: TodoListResult, removed: RemovedTodo): TodoListResult {
    if (list.todos.some((todo) => todo.id === removed.todo.id)) {
      return this.withTodoUpdated(list, removed.todo.id, () => removed.todo);
    }
    return {
      ...list,
      todos: [
        ...list.todos.slice(0, removed.index),
        removed.todo,
        ...list.todos.slice(removed.index),
      ],
    };
  },

  // 만든 할 일 응답으로 임시 행을 바꾼다. 그사이 다시 받아 임시 행이 사라졌으면 서버 행이 없을 때만 끝에 붙인다
  withTodoSaved(list: TodoListResult, optimisticId: number, saved: Todo): TodoListResult {
    if (list.todos.some((todo) => todo.id === optimisticId)) {
      return this.withTodoUpdated(list, optimisticId, () => saved);
    }
    if (list.todos.some((todo) => todo.id === saved.id)) {
      return list;
    }
    return this.withTodoAdded(list, saved);
  },
};
