import { ErrorCode } from '@aido/api/errors';
import { fail, ok, type Result } from '@src/core/errors/result';
import { createSessionEpoch } from '@src/core/session/session-epoch';
import { type ApiError, NetworkError } from '@src/shared/errors';
import {
  createApiError,
  createAppLifecycleGatewayStub,
  createPendingResponse,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import { type TodoDeletion, TodoDeletionPolicy } from '../domains/todo-deletion.model';
import type { TodoEditScope } from '../domains/todo-repeat.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import {
  type TodoDeletionEvent,
  type TodoDeletionQueryCache,
  TodoDeletionSession,
} from './todo-deletion.session';

const HOLD_MS = 6000;
const MILK = createSubTodo({ id: 11, title: '우유' });
const BREAD = createSubTodo({ id: 12, title: '빵' });
const SHOPPING = createParentTodo({ id: 5, title: '장보기', subTodos: [MILK, BREAD] });
const FIRST = createParentTodo({ id: 1, title: '첫째' });
const SECOND = createParentTodo({ id: 2, title: '둘째' });
const OCCURRENCE = createParentTodo({ id: 3, recurrenceGroupId: 'series-1' });
const NEXT_OCCURRENCE = createParentTodo({
  id: 4,
  startDate: createDateKey('2026-03-15'),
  recurrenceGroupId: 'series-1',
});

type DeleteTodo = (todoId: number, scope?: TodoEditScope) => Promise<Result<void, ApiError>>;
type DeleteSubTodo = (todoId: number, subTodoId: number) => Promise<Result<Todo, ApiError>>;

/** 화면에 보이는 목록 하나를 가진 캐시. 다시 맞춘 횟수를 적는다 */
function createQueryCacheFake(initialTodos: readonly Todo[]) {
  let shownTodos = [...initialTodos];
  const settled: { deletedIds: number[][]; restoredCount: number } = {
    deletedIds: [],
    restoredCount: 0,
  };
  const queryCache: TodoDeletionQueryCache = {
    hide: (target) => {
      const before = shownTodos;
      shownTodos = TodoDeletionPolicy.withoutDeleted([target], shownTodos);
      if (target.kind === 'sub-todo') {
        return {
          removedTodos: [],
          restore: () => {
            const removed = TodoPolicy.findSubTodoSnapshot(target.todo, target.subTodo.id);
            shownTodos = shownTodos.map((todo) =>
              todo.id === target.todo.id && removed != null
                ? TodoPolicy.withSubTodoRestored(todo, removed)
                : todo,
            );
          },
        };
      }
      const removedTodos = before.filter((todo) => !shownTodos.includes(todo));
      return {
        removedTodos,
        restore: () => {
          shownTodos = before.filter(
            (todo) => shownTodos.includes(todo) || removedTodos.includes(todo),
          );
        },
      };
    },
    settleDeleted: (deletions) => {
      settled.deletedIds.push(deletions.map(({ todo }) => todo.id));
    },
    settleRestored: () => {
      settled.restoredCount += 1;
    },
  };
  return {
    queryCache,
    settled,
    getShownIds: () => shownTodos.map((todo) => todo.id),
    getShownSubTodoIds: () =>
      shownTodos.flatMap(({ subTodos }) => subTodos.map((subTodo) => subTodo.id)),
  };
}

function createSession({
  deleteTodo = async () => ok(undefined),
  deleteSubTodo = async () => ok(SHOPPING),
  todos = [FIRST, SECOND, OCCURRENCE, NEXT_OCCURRENCE],
}: { deleteTodo?: DeleteTodo; deleteSubTodo?: DeleteSubTodo; todos?: readonly Todo[] } = {}) {
  const todoApi = { deleteTodo: jest.fn(deleteTodo) };
  const subTodoApi = { deleteSubTodo: jest.fn(deleteSubTodo) };
  const appLifecycle = createAppLifecycleGatewayStub();
  const sessionEpoch = createSessionEpoch();
  const cache = createQueryCacheFake(todos);
  const session = new TodoDeletionSession({
    todoApi,
    subTodoApi,
    queryCache: cache.queryCache,
    appLifecycle,
    sessionEpoch,
  });
  const events: TodoDeletionEvent[] = [];
  session.subscribe((event) => events.push(event));

  return {
    session,
    todoApi,
    subTodoApi,
    appLifecycle,
    sessionEpoch,
    settled: cache.settled,
    getShownIds: cache.getShownIds,
    getShownSubTodoIds: cache.getShownSubTodoIds,
    getEventTypes: () => events.map((event) => event.type),
    /** 가장 최근 토스트의 되돌리기 */
    undo: () => {
      const held = events.findLast((event) => event.type === 'held');
      if (held == null) {
        throw new Error('지우기로 한 할 일이 없다');
      }
      held.undo();
    },
    getHeldCount: () => events.findLast((event) => event.type === 'held')?.deletions.length,
  };
}

const withoutDeletedTodos = (todos: Todo[], deletions: readonly TodoDeletion[]) =>
  TodoDeletionPolicy.withoutDeleted(deletions, todos);

describe('TodoDeletionSession', () => {
  setupFakeTimersPerTest();

  describe('기다렸다 보내기', () => {
    it('화면에서 바로 빼고 되돌릴 시간이 지난 때 한 번만 보낸다', async () => {
      // Given
      const { session, todoApi, settled, getShownIds, getEventTypes } = createSession();

      // When
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS - 1);

      // Then
      expect(getShownIds()).toEqual([2, 3, 4]);
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();

      // When
      await jest.advanceTimersByTimeAsync(1);
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[1, undefined]]);
      expect(settled).toEqual({ deletedIds: [[1]], restoredCount: 0 });
      expect(getEventTypes()).toEqual(['held', 'released', 'deleted']);
    });

    it('되돌리면 제자리에 돌아오고 보내지 않는다', async () => {
      // Given
      const { session, todoApi, settled, getShownIds, getEventTypes, undo } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      undo();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(getShownIds()).toEqual([1, 2, 3, 4]);
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
      expect(settled).toEqual({ deletedIds: [], restoredCount: 1 });
      expect(getEventTypes()).toEqual(['held', 'released', 'undone']);
    });

    it('보내기 시작한 뒤에 눌린 되돌리기는 아무 일도 하지 않는다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session, getShownIds, getEventTypes, undo } = createSession({
        deleteTodo: () => pending.response,
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // When
      undo();
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);
      undo();

      // Then
      expect(getShownIds()).toEqual([2, 3, 4]);
      expect(getEventTypes()).toEqual(['held', 'released', 'deleted']);
    });

    it('같은 할 일을 두 번 지워도 한 번만 센다', () => {
      // Given
      const { session, getEventTypes } = createSession();

      // When
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // Then
      expect(getEventTypes()).toEqual(['held']);
    });
  });

  describe('이어서 지우기', () => {
    it('시간을 다시 재고 함께 보낸다', async () => {
      // Given
      const { session, todoApi, getHeldCount } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS - 1);

      // When
      session.hold({ kind: 'todo', todo: SECOND }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS - 1);

      // Then
      expect(getHeldCount()).toBe(2);
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();

      // When
      await jest.advanceTimersByTimeAsync(1);

      // Then
      expect(todoApi.deleteTodo.mock.calls.map(([todoId]) => todoId)).toEqual([1, 2]);
    });

    it('되돌리기 한 번에 반복 범위까지 모두 되살린다', async () => {
      // Given
      const { session, todoApi, getShownIds, undo } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      session.hold(
        { kind: 'todo', todo: OCCURRENCE, scope: 'THIS_AND_FOLLOWING' },
        { holdMs: HOLD_MS },
      );
      expect(getShownIds()).toEqual([2]);

      // When
      undo();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(getShownIds()).toEqual([1, 2, 3, 4]);
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
    });

    it('보내는 중에 지운 것은 새 묶음이라 앞의 것을 되살리지 않는다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session, getShownIds, getHeldCount, undo } = createSession({
        deleteTodo: () => pending.response,
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // When
      session.hold({ kind: 'todo', todo: SECOND }, { holdMs: HOLD_MS });
      expect(getHeldCount()).toBe(1);
      undo();

      // Then
      expect(getShownIds()).toEqual([2, 3, 4]);
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);
    });

    it('같은 반복은 앞 요청이 끝난 뒤 다음을 보내고 범위를 그대로 싣는다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session, todoApi } = createSession({ deleteTodo: () => pending.response });
      session.hold({ kind: 'todo', todo: OCCURRENCE, scope: 'THIS_ONLY' }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: NEXT_OCCURRENCE, scope: 'ALL' }, { holdMs: HOLD_MS });

      // When
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[3, 'THIS_ONLY']]);

      // When
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([
        [3, 'THIS_ONLY'],
        [4, 'ALL'],
      ]);
    });
  });

  describe('하위 할 일', () => {
    it('할 일과 같은 시간을 기다렸다 그 항목만 지우는 요청을 한 번 보낸다', async () => {
      // Given
      const { session, todoApi, subTodoApi, getShownIds, getShownSubTodoIds, getEventTypes } =
        createSession({ todos: [SHOPPING] });

      // When
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });

      // Then
      expect(getShownIds()).toEqual([5]);
      expect(getShownSubTodoIds()).toEqual([12]);
      expect(subTodoApi.deleteSubTodo).not.toHaveBeenCalled();

      // When
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(subTodoApi.deleteSubTodo.mock.calls).toEqual([[5, 11]]);
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
      expect(getEventTypes()).toEqual(['held', 'released', 'deleted']);
    });

    it('이어서 지우면 할 일과 한 묶음이라 되돌리기 한 번에 순서까지 돌아온다', async () => {
      // Given
      const { session, subTodoApi, getHeldCount, getShownIds, getShownSubTodoIds, undo } =
        createSession({ todos: [SHOPPING, FIRST] });
      const withoutMilk = TodoPolicy.withSubTodoRemoved(SHOPPING, MILK.id);
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });
      session.hold({ kind: 'sub-todo', todo: withoutMilk, subTodo: BREAD }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      expect(getHeldCount()).toBe(3);

      // When
      undo();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(getShownIds()).toEqual([5, 1]);
      expect(getShownSubTodoIds()).toEqual([11, 12]);
      expect(subTodoApi.deleteSubTodo).not.toHaveBeenCalled();
    });

    it('부모 할 일을 이어서 지우면 하위 할 일 요청은 보내지 않고 함께 지운 것으로 본다', async () => {
      // Given
      const { session, todoApi, subTodoApi, getEventTypes } = createSession({ todos: [SHOPPING] });
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: SHOPPING }, { holdMs: HOLD_MS });

      // When
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[5, undefined]]);
      expect(subTodoApi.deleteSubTodo).not.toHaveBeenCalled();
      expect(getEventTypes().filter((type) => type === 'deleted')).toHaveLength(2);
    });

    it('부모 할 일을 지우지 못하면 함께 지운 하위 할 일까지 되살린다', async () => {
      // Given
      const { session, getShownIds, getShownSubTodoIds, getEventTypes } = createSession({
        todos: [SHOPPING],
        deleteTodo: async () => fail(createApiError(ErrorCode.SYS_0001)),
      });
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: SHOPPING }, { holdMs: HOLD_MS });

      // When
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(getShownIds()).toEqual([5]);
      expect(getShownSubTodoIds()).toEqual([11, 12]);
      expect(getEventTypes().filter((type) => type === 'failed')).toHaveLength(1);
    });

    it('다른 기기에서 이미 지운 하위 할 일이면 지운 것으로 본다', async () => {
      // Given
      const { session, getShownSubTodoIds, getEventTypes } = createSession({
        todos: [SHOPPING],
        deleteSubTodo: async () => fail(createApiError(ErrorCode.TODO_0822)),
      });
      session.hold({ kind: 'sub-todo', todo: SHOPPING, subTodo: MILK }, { holdMs: HOLD_MS });

      // When
      await session.flush();

      // Then
      expect(getShownSubTodoIds()).toEqual([12]);
      expect(getEventTypes()).toEqual(['held', 'released', 'deleted']);
    });
  });

  describe('앱 상태와 세션', () => {
    it('앱이 뒤로 가면 바로 보내고 잠깐 가려졌을 때는 기다린다', async () => {
      // Given
      const { session, todoApi, appLifecycle } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      appLifecycle.emit('inactive');

      // Then
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();

      // When
      appLifecycle.emit('background');
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo).toHaveBeenCalledTimes(1);
      expect(appLifecycle.getListenerCount()).toBe(0);
    });

    it('flush는 기다리던 것을 바로 보내고 응답까지 기다린다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session, todoApi, getEventTypes } = createSession({
        deleteTodo: () => pending.response,
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      const flushing = session.flush();

      // Then
      expect(todoApi.deleteTodo).toHaveBeenCalledTimes(1);
      expect(getEventTypes()).not.toContain('deleted');

      // When
      pending.settle();
      await flushing;

      // Then
      expect(getEventTypes()).toContain('deleted');
    });

    it('기다리는 사이 세션이 바뀌면 다른 계정의 토큰으로 보내지 않는다', async () => {
      // Given
      const { session, todoApi, sessionEpoch } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      sessionEpoch.advance();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
    });

    it('같은 반복을 이어 보내는 사이 세션이 바뀌면 다음 요청을 보내지 않는다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session, todoApi, sessionEpoch } = createSession({
        deleteTodo: () => pending.response,
      });
      session.hold({ kind: 'todo', todo: OCCURRENCE }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: NEXT_OCCURRENCE }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // When
      sessionEpoch.advance();
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[OCCURRENCE.id, undefined]]);
    });

    it('응답이 오기 전에 세션이 바뀌면 다음 계정의 화면을 고치지 않는다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(
        fail(createApiError(ErrorCode.SYS_0001)),
      );
      const { session, sessionEpoch, settled, getEventTypes } = createSession({
        deleteTodo: () => pending.response,
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // When
      sessionEpoch.advance();
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(settled).toEqual({ deletedIds: [], restoredCount: 0 });
      expect(getEventTypes()).toEqual(['held', 'released']);
    });

    it('dispose는 보내지 않고 버리며 다음 로그인 뒤에 다시 쓸 수 있다', async () => {
      // Given
      const { session, todoApi, appLifecycle } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      session.dispose();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
      expect(appLifecycle.getListenerCount()).toBe(0);

      // When
      session.hold({ kind: 'todo', todo: SECOND }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[2, undefined]]);
    });
  });

  describe('바로 지우기', () => {
    it('기다리지 않고 지우고 되돌리기를 다시 권하지 않는다', async () => {
      // Given
      const { session, todoApi, getShownIds, getEventTypes } = createSession();

      // When
      const isDeleted = await session.deleteNow([
        { kind: 'todo', todo: FIRST },
        { kind: 'todo', todo: OCCURRENCE, scope: 'ALL' },
      ]);

      // Then
      expect(isDeleted).toBe(true);
      expect(todoApi.deleteTodo.mock.calls).toEqual([
        [1, undefined],
        [3, 'ALL'],
      ]);
      expect(getShownIds()).toEqual([2]);
      expect(getEventTypes()).toEqual(['deleted', 'deleted']);
    });

    it('하나라도 지우지 못하면 되살려 거짓을 주고 실패는 부른 쪽에 맡긴다', async () => {
      // Given
      const { session, getShownIds, getEventTypes } = createSession({
        deleteTodo: async (todoId) =>
          todoId === 2 ? ok(undefined) : fail(createApiError(ErrorCode.SYS_0001)),
      });

      // When
      const isDeleted = await session.deleteNow([
        { kind: 'todo', todo: FIRST },
        { kind: 'todo', todo: SECOND },
      ]);

      // Then
      expect(isDeleted).toBe(false);
      expect(getShownIds()).toEqual([1, 3, 4]);
      expect(getEventTypes()).toEqual(['deleted']);
    });

    it('목록에서 지우고 되돌릴 시간을 기다리던 할 일이면 그 알림을 먼저 닫아 되살아나지 않는다', async () => {
      // Given
      const { session, getShownIds, getEventTypes, undo } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      await session.deleteNow([{ kind: 'todo', todo: FIRST }]);
      undo();

      // Then
      expect(getShownIds()).toEqual([2, 3, 4]);
      expect(getEventTypes().slice(0, 2)).toEqual(['held', 'released']);
      expect(getEventTypes()).not.toContain('undone');
    });
  });

  describe('실패', () => {
    it('실패한 것만 되살리고 여럿이 실패해도 한 번만 알린다', async () => {
      // Given
      const { session, settled, getShownIds, getEventTypes } = createSession({
        deleteTodo: async (todoId) =>
          todoId === 2 ? ok(undefined) : fail(createApiError(ErrorCode.SYS_0001)),
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: SECOND }, { holdMs: HOLD_MS });
      session.hold({ kind: 'todo', todo: OCCURRENCE }, { holdMs: HOLD_MS });

      // When
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(getShownIds()).toEqual([1, 3, 4]);
      expect(settled).toEqual({ deletedIds: [[2]], restoredCount: 1 });
      expect(getEventTypes().filter((type) => type === 'failed')).toHaveLength(1);
      expect(getEventTypes().filter((type) => type === 'deleted')).toHaveLength(1);
    });

    it('연결이 끊겨 요청이 던져져도 되살리고 flush는 던지지 않는다', async () => {
      // Given
      const { session, getShownIds } = createSession({
        deleteTodo: async () => {
          throw new NetworkError();
        },
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      await session.flush();

      // Then
      expect(getShownIds()).toEqual([1, 2, 3, 4]);
    });

    it('다른 기기에서 이미 지운 할 일이면 지운 것으로 본다', async () => {
      // Given
      const { session, settled, getShownIds, getEventTypes } = createSession({
        deleteTodo: async () => fail(createApiError(ErrorCode.TODO_0801)),
      });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      await session.flush();

      // Then
      expect(getShownIds()).toEqual([2, 3, 4]);
      expect(settled.deletedIds).toEqual([[1]]);
      expect(getEventTypes()).toEqual(['held', 'released', 'deleted']);
    });
  });

  describe('read', () => {
    it('기다리는 동안과 보내는 동안 온 응답에서 지운 할 일을 뺀다', async () => {
      // Given
      const pending = createPendingResponse<Result<void, ApiError>>(ok(undefined));
      const { session } = createSession({ deleteTodo: () => pending.response });
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });

      // When
      const whileHeld = await session.read(async () => [FIRST, SECOND], withoutDeletedTodos);
      await jest.advanceTimersByTimeAsync(HOLD_MS);
      const whileSending = await session.read(async () => [FIRST, SECOND], withoutDeletedTodos);

      // Then
      expect(whileHeld).toEqual([SECOND]);
      expect(whileSending).toEqual([SECOND]);
      pending.settle();
      await jest.advanceTimersByTimeAsync(0);
    });

    it('지우기 전에 시작했거나 지워진 뒤에 도착한 늦은 응답에서도 뺀다', async () => {
      // Given
      const { session } = createSession();
      const startedBefore = createPendingResponse([FIRST, SECOND]);
      const startedWhileHeld = createPendingResponse([FIRST, SECOND]);
      const readingBefore = session.read(() => startedBefore.response, withoutDeletedTodos);
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      const readingWhileHeld = session.read(() => startedWhileHeld.response, withoutDeletedTodos);

      // When
      startedBefore.settle();
      const lateBefore = await readingBefore;
      await jest.advanceTimersByTimeAsync(HOLD_MS);
      startedWhileHeld.settle();
      const lateWhileHeld = await readingWhileHeld;

      // Then
      expect(lateBefore).toEqual([SECOND]);
      expect(lateWhileHeld).toEqual([SECOND]);
    });

    it('기다리는 동안 시작한 응답이라도 되돌린 뒤에 오면 빼지 않는다', async () => {
      // Given
      const { session, undo } = createSession();
      session.hold({ kind: 'todo', todo: FIRST }, { holdMs: HOLD_MS });
      const late = createPendingResponse([FIRST, SECOND]);
      const reading = session.read(() => late.response, withoutDeletedTodos);

      // When
      undo();
      late.settle();

      // Then
      await expect(reading).resolves.toEqual([FIRST, SECOND]);
    });
  });
});
