import { createEventChannel } from '@src/core/events/event-channel';
import type { AppLifecycleGateway } from '@src/core/ports/app-lifecycle-gateway';
import type { SessionEpoch } from '@src/core/session/session-epoch';
import { createTimerSlots } from '@src/shared/utils/create-timer-slots';
import { groupBy, partition, union, uniq } from 'es-toolkit';
import { match } from 'ts-pattern';

import type { SubTodoApi } from '../apis/sub-todo.api';
import type { TodoApi } from '../apis/todo.api';
import {
  type TodoDeletion,
  TodoDeletionPolicy,
  type TodoDeletionTarget,
} from '../domains/todo-deletion.model';
import { isSubTodoUnavailableError, isTodoUnavailableError } from '../domains/todo.error';

/** 화면에서 뺀 것. 되돌리면 뺀 자리에 다시 넣는다 */
interface HiddenTodos {
  readonly removedTodos: TodoDeletion['removedTodos'];
  restore(): void;
}

/** 조회 캐시. 조립하는 곳이 `queries/`의 cache helper로 만든다 */
export interface TodoDeletionQueryCache {
  hide(target: TodoDeletionTarget): HiddenTodos;
  /** 서버가 지운 뒤 앱이 계산하지 못하는 값만 다시 맞춘다 */
  settleDeleted(deletions: readonly TodoDeletion[]): void;
  /** 되돌렸거나 지우지 못해 서버 값으로 다시 맞춘다 */
  settleRestored(): void;
}

interface TodoDeletionSessionPorts {
  todoApi: Pick<TodoApi, 'deleteTodo'>;
  subTodoApi: Pick<SubTodoApi, 'deleteSubTodo'>;
  queryCache: TodoDeletionQueryCache;
  appLifecycle: Pick<AppLifecycleGateway, 'subscribe'>;
  sessionEpoch: Pick<SessionEpoch, 'current'>;
}

export type TodoDeletionEvent =
  /** 지우기로 한 것이 더해졌다. `undo`는 이 묶음을 보내기 전까지만 되살린다 */
  | { type: 'held'; deletions: readonly TodoDeletion[]; undo: () => void }
  /** 더는 되돌릴 수 없다(보내기 시작했거나 버렸다) */
  | { type: 'released' }
  | { type: 'undone'; deletions: readonly TodoDeletion[] }
  | { type: 'deleted'; deletion: TodoDeletion }
  /** 지우지 못해 되살렸다. 함께 보낸 것이 여럿 실패해도 한 번만 알린다 */
  | { type: 'failed'; deletion: TodoDeletion; error: unknown };

interface HeldDeletion {
  readonly deletion: TodoDeletion;
  readonly hidden: HiddenTodos;
  /** 지우기로 한 계정의 세션 세대. 다른 계정의 토큰으로 보내지 않게 비교한다 */
  readonly epoch: number;
  /** 되살린 뒤에는 늦게 온 조회에서도 빼지 않는다 */
  isRestored: boolean;
}

interface HeldBatch {
  readonly held: HeldDeletion[];
}

interface DeletionFailure {
  readonly deletion: TodoDeletion;
  readonly error: unknown;
}

/** 지우기를 화면에만 먼저 보이고 되돌릴 시간이 지나면 보낸다. 시트·화면이 닫혀도 이어지게 앱에 하나다 */
export class TodoDeletionSession {
  readonly #todoApi: TodoDeletionSessionPorts['todoApi'];
  readonly #subTodoApi: TodoDeletionSessionPorts['subTodoApi'];
  readonly #queryCache: TodoDeletionSessionPorts['queryCache'];
  readonly #appLifecycle: TodoDeletionSessionPorts['appLifecycle'];
  readonly #sessionEpoch: TodoDeletionSessionPorts['sessionEpoch'];
  readonly #events = createEventChannel<TodoDeletionEvent>('todo-deletion');
  readonly #timers = createTimerSlots<'send'>();
  /** 아직 되돌릴 수 있는 것 */
  #batch: HeldBatch | null = null;
  /** 보내고 응답을 기다리는 것 */
  readonly #sending = new Map<HeldBatch, Promise<DeletionFailure | null>>();
  #unsubscribeLifecycle: (() => void) | null = null;

  constructor({
    todoApi,
    subTodoApi,
    queryCache,
    appLifecycle,
    sessionEpoch,
  }: TodoDeletionSessionPorts) {
    this.#todoApi = todoApi;
    this.#subTodoApi = subTodoApi;
    this.#queryCache = queryCache;
    this.#appLifecycle = appLifecycle;
    this.#sessionEpoch = sessionEpoch;
  }

  subscribe = (listener: (event: TodoDeletionEvent) => void): (() => void) =>
    this.#events.subscribe(listener);

  /** 화면에서 바로 빼고 `holdMs` 뒤에 보낸다. 그 안에 또 지우면 한 묶음이 되고 시간을 다시 잰다 */
  hold = (target: TodoDeletionTarget, { holdMs }: { holdMs: number }): void => {
    const isAlreadyHeld = this.#getUnsettled().some(({ deletion }) =>
      TodoDeletionPolicy.isSameTarget(deletion, target),
    );
    if (isAlreadyHeld) {
      return;
    }
    const batch: HeldBatch = this.#batch ?? { held: [] };
    this.#batch = batch;
    batch.held.push(this.#hide(target));
    // 앱이 뒤로 가면 다시 돌아오지 않을 수 있어 바로 보낸다. 제어 센터처럼 잠깐 가려진 때(inactive)는 기다린다
    this.#unsubscribeLifecycle ??= this.#appLifecycle.subscribe((state) => {
      if (state === 'background') {
        this.flush();
      }
    });
    this.#timers.set('send', this.flush, holdMs);
    this.#events.emit({
      type: 'held',
      deletions: batch.held.map(({ deletion }) => deletion),
      undo: () => this.#undo(batch),
    });
  };

  /** 기다리는 것을 바로 보내고, 보내는 중인 것까지 끝나면 풀린다. 실패는 이벤트로 알리고 던지지 않는다 */
  flush = async (): Promise<void> => {
    const batch = this.#release();
    if (batch != null) {
      this.#startSending(batch).then((failure) => {
        if (failure != null) {
          this.#events.emit({ type: 'failed', ...failure });
        }
      });
    }
    await Promise.all(this.#sending.values());
  };

  /**
   * 되돌릴 시간을 두지 않고 바로 지운다. 되돌리기를 다시 권하지 않게 `held`를 알리지 않고, 실패도 부른 쪽이 그 자리에서 보인다.
   * 모두 지웠으면 true다. 이미 지워진 것도 지운 것으로 본다
   */
  deleteNow = async (targets: readonly TodoDeletionTarget[]): Promise<boolean> => {
    // 목록에서 이미 지우기로 한 것이면 그 요청을 먼저 끝낸다. 같은 할 일을 두 번 지우거나 옛 알림의 되돌리기가 되살리지 않게 한다
    const unsettled = this.#getUnsettled();
    const isUnsettled = (target: TodoDeletionTarget) =>
      unsettled.some(({ deletion }) => TodoDeletionPolicy.isSameTarget(deletion, target));
    if (targets.some(isUnsettled)) {
      await this.flush();
    }
    return (await this.#startSending({ held: targets.map(this.#hide) })) == null;
  };

  /** 지우기로 했거나 보내는 중인 것을 응답에서 뺀다. 요청하는 사이 지워진 것도 늦은 응답에 남아 있어 시작할 때의 것까지 본다 */
  read = async <T>(
    request: () => Promise<T>,
    withoutDeleted: (data: T, deletions: readonly TodoDeletion[]) => T,
  ): Promise<T> => {
    const heldAtStart = this.#getUnsettled();
    const data = await request();
    const deletions = union(heldAtStart, this.#getUnsettled())
      .filter(({ isRestored }) => !isRestored)
      .map(({ deletion }) => deletion);
    return deletions.length === 0 ? data : withoutDeleted(data, deletions);
  };

  /** 세션이 끝나 토큰이 없다. 기다리던 것은 보내지 않고 버린다. 다음 로그인 뒤 다시 쓸 수 있다 */
  dispose = (): void => {
    this.#release();
    this.#sending.clear();
  };

  #undo = (batch: HeldBatch): void => {
    if (this.#batch !== batch) {
      return;
    }
    this.#release();
    this.#restore(batch.held);
    this.#queryCache.settleRestored();
    this.#events.emit({
      type: 'undone',
      deletions: batch.held.map(({ deletion }) => deletion),
    });
  };

  #hide = (target: TodoDeletionTarget): HeldDeletion => {
    const hidden = this.#queryCache.hide(target);
    return {
      deletion: { ...target, removedTodos: hidden.removedTodos },
      hidden,
      epoch: this.#sessionEpoch.current(),
      isRestored: false,
    };
  };

  #startSending = (batch: HeldBatch): Promise<DeletionFailure | null> => {
    const sending = this.#send(batch).finally(() => this.#sending.delete(batch));
    this.#sending.set(batch, sending);
    return sending;
  };

  /** 지우지 못한 것은 되살린다. 어디에 알릴지는 부른 쪽이 정한다 */
  #send = async (batch: HeldBatch): Promise<DeletionFailure | null> => {
    const { held } = batch;
    const isSameSession = () => held.every(({ epoch }) => epoch === this.#sessionEpoch.current());
    if (!isSameSession()) {
      return null;
    }
    // 할 일을 지우면 하위 할 일도 지워진다. 따로 보내지 않고 그 할 일의 결과를 따른다
    const getRequest = (each: HeldDeletion) =>
      held.find(({ deletion }) => TodoDeletionPolicy.coversSubTodo(deletion, each.deletion)) ??
      each;
    const requests = uniq(held.map(getRequest));
    // 같은 반복 묶음은 앞 요청이 뒤 요청의 회차를 지울 수 있어 지운 순서대로 보낸다
    const groups = Object.values(
      groupBy(requests, ({ deletion: { todo } }) => todo.recurrenceGroupId ?? `todo-${todo.id}`),
    );
    const failures = new Map<HeldDeletion, unknown>();
    await Promise.all(
      groups.map(async (group) => {
        for (const each of group) {
          // 앞 응답을 기다리는 사이 계정이 바뀌면 다음 요청이 새 계정의 토큰으로 나간다
          if (!isSameSession()) {
            return;
          }
          const error = await this.#findDeleteError(each.deletion);
          if (error != null) {
            failures.set(each, error);
          }
        }
      }),
    );
    // 다시 받는 조회가 서버가 이미 지운 것을 달력 숫자에서 한 번 더 빼지 않게 먼저 내린다
    this.#sending.delete(batch);
    // 기다리는 사이 로그아웃했으면 이 응답은 다음 계정의 화면과 무관하다
    if (!isSameSession()) {
      return null;
    }
    const [failed, deleted] = partition(held, (each) => failures.has(getRequest(each)));
    if (deleted.length > 0) {
      this.#queryCache.settleDeleted(deleted.map(({ deletion }) => deletion));
    }
    for (const { deletion } of deleted) {
      this.#events.emit({ type: 'deleted', deletion });
    }
    const [firstFailure] = failures;
    if (firstFailure == null) {
      return null;
    }
    this.#restore(failed);
    this.#queryCache.settleRestored();
    const [{ deletion }, error] = firstFailure;
    return { deletion, error };
  };

  /** 다른 기기에서 이미 지웠으면 지운 것이다 */
  #findDeleteError = async (deletion: TodoDeletion): Promise<unknown> => {
    try {
      const result = await match(deletion)
        .with({ kind: 'todo' }, async ({ todo, scope }) => this.#todoApi.deleteTodo(todo.id, scope))
        .with({ kind: 'sub-todo' }, async ({ todo, subTodo }) =>
          this.#subTodoApi.deleteSubTodo(todo.id, subTodo.id),
        )
        .exhaustive();
      const isDeleted =
        result.ok ||
        isTodoUnavailableError(result.error) ||
        isSubTodoUnavailableError(result.error);
      return isDeleted ? null : result.error;
    } catch (error) {
      return error;
    }
  };

  /** 나중에 뺀 것부터 넣어야 앞서 적어 둔 자리가 맞는다 */
  #restore = (held: readonly HeldDeletion[]): void => {
    for (const each of held.toReversed()) {
      each.isRestored = true;
      each.hidden.restore();
    }
  };

  /** 더 더하거나 되돌릴 수 없게 묶음을 떼어 낸다 */
  #release = (): HeldBatch | null => {
    const batch = this.#batch;
    this.#batch = null;
    this.#timers.clearAll();
    this.#unsubscribeLifecycle?.();
    this.#unsubscribeLifecycle = null;
    if (batch != null) {
      this.#events.emit({ type: 'released' });
    }
    return batch;
  };

  #getUnsettled = (): HeldDeletion[] => [
    ...[...this.#sending.keys()].flatMap(({ held }) => held),
    ...(this.#batch?.held ?? []),
  ];
}
