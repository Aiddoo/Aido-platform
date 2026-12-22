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

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import { type TodoDeletion, TodoDeletionPolicy } from '../domains/todo-deletion.model';
import type { TodoEditScope } from '../domains/todo-repeat.model';
import type { Todo } from '../domains/todo.model';
import {
  type TodoDeletionEvent,
  type TodoDeletionQueryCache,
  TodoDeletionSession,
} from './todo-deletion.session';

const HOLD_MS = 6000;
const FIRST = createParentTodo({ id: 1, title: '첫째' });
const SECOND = createParentTodo({ id: 2, title: '둘째' });
const OCCURRENCE = createParentTodo({ id: 3, recurrenceGroupId: 'series-1' });
const NEXT_OCCURRENCE = createParentTodo({
  id: 4,
  startDate: createDateKey('2026-03-15'),
  recurrenceGroupId: 'series-1',
});

type DeleteTodo = (todoId: number, scope?: TodoEditScope) => Promise<Result<void, ApiError>>;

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
  return { queryCache, settled, getShownIds: () => shownTodos.map((todo) => todo.id) };
}

function createSession({
  deleteTodo = async () => ok(undefined),
  todos = [FIRST, SECOND, OCCURRENCE, NEXT_OCCURRENCE],
}: { deleteTodo?: DeleteTodo; todos?: readonly Todo[] } = {}) {
  const todoApi = { deleteTodo: jest.fn(deleteTodo) };
  const appLifecycle = createAppLifecycleGatewayStub();
  const sessionEpoch = createSessionEpoch();
  const cache = createQueryCacheFake(todos);
  const session = new TodoDeletionSession({
    todoApi,
    queryCache: cache.queryCache,
    appLifecycle,
    sessionEpoch,
  });
  const events: TodoDeletionEvent[] = [];
  session.subscribe((event) => events.push(event));

  return {
    session,
    todoApi,
    appLifecycle,
    sessionEpoch,
    settled: cache.settled,
    getShownIds: cache.getShownIds,
    getEventTypes: () => events.map((event) => event.type),
    /** 가장 최근 토스트의 되돌리기 */
    undo: () => {
      const held = events.findLast((event) => event.type === 'held');
      if (held == null) {
        throw new Error('지우기로 한 할 일이 없다');
      }
      held.undo();
    },
    getHeldCount: () => events.findLast((event) => event.type === 'held')?.count,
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

      // Then
      expect(getEventTypes()).toEqual(['held']);
    });
  });

  describe('이어서 지우기', () => {
    it('시간을 다시 재고 함께 보낸다', async () => {
      // Given
      const { session, todoApi, getHeldCount } = createSession();
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS - 1);

      // When
      session.hold({ todo: SECOND }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
      session.hold({ todo: OCCURRENCE, scope: 'THIS_AND_FOLLOWING' }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // When
      session.hold({ todo: SECOND }, { holdMs: HOLD_MS });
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
      session.hold({ todo: OCCURRENCE, scope: 'THIS_ONLY' }, { holdMs: HOLD_MS });
      session.hold({ todo: NEXT_OCCURRENCE, scope: 'ALL' }, { holdMs: HOLD_MS });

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

  describe('앱 상태와 세션', () => {
    it('앱이 뒤로 가면 바로 보내고 잠깐 가려졌을 때는 기다린다', async () => {
      // Given
      const { session, todoApi, appLifecycle } = createSession();
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: OCCURRENCE }, { holdMs: HOLD_MS });
      session.hold({ todo: NEXT_OCCURRENCE }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

      // When
      session.dispose();
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo).not.toHaveBeenCalled();
      expect(appLifecycle.getListenerCount()).toBe(0);

      // When
      session.hold({ todo: SECOND }, { holdMs: HOLD_MS });
      await jest.advanceTimersByTimeAsync(HOLD_MS);

      // Then
      expect(todoApi.deleteTodo.mock.calls).toEqual([[2, undefined]]);
    });
  });

  describe('실패', () => {
    it('실패한 것만 되살리고 여럿이 실패해도 한 번만 알린다', async () => {
      // Given
      const { session, settled, getShownIds, getEventTypes } = createSession({
        deleteTodo: async (todoId) =>
          todoId === 2 ? ok(undefined) : fail(createApiError(ErrorCode.SYS_0001)),
      });
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
      session.hold({ todo: SECOND }, { holdMs: HOLD_MS });
      session.hold({ todo: OCCURRENCE }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });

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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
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
      session.hold({ todo: FIRST }, { holdMs: HOLD_MS });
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
