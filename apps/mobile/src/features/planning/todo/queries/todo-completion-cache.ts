import type { MutationFilters, QueryClient, QueryKey } from '@tanstack/react-query';
import { isMatching } from 'ts-pattern';

import type { TodoDateSpan } from '../domains/todo-schedule.model';
import { TODO_MUTATION_KEYS } from './todo-mutation-keys';

export interface TodoWriteTicket {
  sequence: number;
  startedWithOthers: boolean;
  /** 이 쓰기가 멈춰 새 값을 못 받은 조회 */
  interruptedKeys: readonly QueryKey[];
}

export interface CompletionTarget {
  todoId: number;
  subTodoId?: number;
}

export class CompletionWrite {
  readonly ticket: TodoWriteTicket;
  readonly span: TodoDateSpan;
  readonly #previous: Map<string, boolean>;
  #finished = false;

  constructor(ticket: TodoWriteTicket, span: TodoDateSpan, previous: Map<string, boolean>) {
    this.ticket = ticket;
    this.span = span;
    this.#previous = previous;
  }

  // 뒤 요청이 진행 중이면 지금 덮지 않고 그 요청이 실패할 때 복구할 값만 넘긴다.
  finish = (
    writes: readonly CompletionWrite[],
    saved: boolean | null,
  ): ReadonlyMap<string, boolean> => {
    this.#finished = true;
    const active = writes.filter((write) => !write.#finished);
    const changes = new Map<string, boolean>();
    for (const [key, previous] of this.#previous) {
      if (saved != null) {
        for (const earlier of active) {
          if (earlier.ticket.sequence < this.ticket.sequence) {
            earlier.#previous.delete(key);
          }
        }
      }
      const next = active.find(
        (other) => other.ticket.sequence > this.ticket.sequence && other.#previous.has(key),
      );
      const value = saved ?? previous;
      if (next == null) {
        changes.set(key, value);
      } else {
        next.#previous.set(key, value);
      }
    }
    this.#previous.clear();
    return changes;
  };
}

export function completionFilter({ todoId, subTodoId }: CompletionTarget): MutationFilters {
  const mutationKey =
    subTodoId == null
      ? TODO_MUTATION_KEYS.completionWrites()
      : TODO_MUTATION_KEYS.subTodoCompletionWrites();
  const target = subTodoId == null ? { todoId } : { todoId, subTodoId };
  return { mutationKey, predicate: ({ state }) => isMatching(target, state.variables) };
}

export function pendingCompletions(queryClient: QueryClient, target: CompletionTarget) {
  return queryClient
    .getMutationCache()
    .findAll({ ...completionFilter(target), status: 'pending' })
    .map(({ state }) => state.context)
    .filter((context) => context instanceof CompletionWrite)
    .sort((left, right) => left.ticket.sequence - right.ticket.sequence);
}
