import {
  type ListReminderNudgeAvailabilityParams,
  ReminderNudgeAvailabilityReaderPort,
} from "#api/modules/social/reminder-nudges/application/ports/reminder-nudge-availability.reader.port";
import type { ReminderNudgeAvailabilityReadModel } from "#api/modules/social/reminder-nudges/application/read-models/reminder-nudge-availability.read-model";
import { resolveReminderNudgeAvailability } from "#api/modules/social/reminder-nudges/domain/reminder-nudge-availability.domain-service";

// 사람마다 할 일이 있는 날과 마지막 리마인드 콕 시각만 든다. 판정은 운영과 같은 도메인 함수다
export class InMemoryReminderNudgeAvailabilityReader extends ReminderNudgeAvailabilityReaderPort {
  readonly #todoDates: { readonly ownerId: string; readonly date: Temporal.PlainDate }[] = [];
  readonly #lastSentAt = new Map<string, Temporal.Instant>();

  addTodo(ownerId: string, date: Temporal.PlainDate): void {
    this.#todoDates.push({ ownerId, date });
  }

  recordSent(senderId: string, receiverId: string, sentAt: Temporal.Instant): void {
    this.#lastSentAt.set(`${senderId}:${receiverId}`, sentAt);
  }

  async listForReceivers(
    params: ListReminderNudgeAvailabilityParams,
  ): Promise<ReminderNudgeAvailabilityReadModel[]> {
    const { senderId, receivers, today, now } = params;
    return receivers.map(({ userId, isFriend }) =>
      resolveReminderNudgeAvailability({
        isFriend,
        todayTodoCount: this.#todoDates.filter(
          (todo) => todo.ownerId === userId.value && todo.date.equals(today),
        ).length,
        lastSentAt: this.#lastSentAt.get(`${senderId.value}:${userId.value}`) ?? null,
        now,
      }),
    );
  }
}
