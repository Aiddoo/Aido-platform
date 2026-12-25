import {
  type TodoSeriesCatchUpCheck,
  TodoSeriesCatchUpThrottlePort,
} from "#api/modules/planning/todo-series/application/ports/todo-series-catch-up-throttle.port";

function toKey({ userId, date }: TodoSeriesCatchUpCheck): string {
  return `${userId.value}:${date.toString()}`;
}

/** 여러 UseCase에 같은 것을 넘기면 서버 여러 대가 캐시 하나를 함께 쓰는 것과 같다 */
export class InMemoryTodoSeriesCatchUpThrottle extends TodoSeriesCatchUpThrottlePort {
  /** 캐시 서버가 죽은 때. 기록이 남지 않고 읽어도 없다 */
  isDown = false;
  readonly #nextCheckAt = new Map<string, Temporal.Instant>();

  async findNextCheckAt(check: TodoSeriesCatchUpCheck): Promise<Temporal.Instant | null> {
    return this.isDown ? null : (this.#nextCheckAt.get(toKey(check)) ?? null);
  }

  async storeNextCheckAt(
    check: TodoSeriesCatchUpCheck,
    nextCheckAt: Temporal.Instant,
  ): Promise<void> {
    if (!this.isDown) {
      this.#nextCheckAt.set(toKey(check), nextCheckAt);
    }
  }
}
