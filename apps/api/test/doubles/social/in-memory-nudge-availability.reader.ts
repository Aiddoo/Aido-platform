import {
  type ListNudgeAvailabilityParams,
  NudgeAvailabilityReaderPort,
} from "#api/modules/social/nudges/application/ports/nudge-availability.reader.port";
import type { NudgeAvailabilityReadModel } from "#api/modules/social/nudges/application/read-models/nudge-availability.read-model";
import { resolveNudgeAvailability } from "#api/modules/social/nudges/domain/nudge-availability.domain-service";

// 보낸 사람과 할 일마다 마지막 콕 시각만 든다. 판정은 운영과 같은 도메인 함수다
export class InMemoryNudgeAvailabilityReader extends NudgeAvailabilityReaderPort {
  readCount = 0;
  readonly #lastSentAt = new Map<string, Temporal.Instant>();

  recordSent(senderId: string, todoId: number, sentAt: Temporal.Instant): void {
    this.#lastSentAt.set(`${senderId}:${todoId}`, sentAt);
  }

  async listForTodos(params: ListNudgeAvailabilityParams): Promise<NudgeAvailabilityReadModel[]> {
    this.readCount += 1;
    const { senderId, todos, today, now } = params;
    return todos.map((todo) =>
      resolveNudgeAvailability({
        todo,
        today,
        lastSentAt: this.#lastSentAt.get(`${senderId.value}:${todo.todoId.value}`) ?? null,
        now,
      }),
    );
  }
}
