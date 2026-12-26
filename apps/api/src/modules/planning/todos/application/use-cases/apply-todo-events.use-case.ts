import { randomUUID } from "node:crypto";

import { chunkBy } from "es-toolkit";

import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { DomainEventPublisherPort } from "#api/shared/application/ports/domain-event-publisher.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import type { DomainEvent } from "#api/shared/domain/model/domain-event";

import { TodoOccurrencesChangedEvent } from "../../../todo-series/domain/todo-occurrences-changed.event.js";
import { TodoOccurrencesCreatedEvent } from "../../../todo-series/domain/todo-occurrences-created.event.js";
import { TodoSeriesChangedEvent } from "../../../todo-series/domain/todo-series-changed.event.js";
import type { TodoSeriesChangeEventName } from "../../../todo-series/domain/todo-series-published-events.constants.js";
import { TodoCategoryChangedEvent } from "../../domain/todo-category-changed.event.js";
import { TodoChangedEvent } from "../../domain/todo-changed.event.js";
import { TodoCreatedEvent } from "../../domain/todo-created.event.js";
import { TodoDeletedEvent } from "../../domain/todo-deleted.event.js";
import { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoChangeEventName } from "../../domain/todo-published-events.constants.js";
import { TodoRescheduledEvent } from "../../domain/todo-rescheduled.event.js";
import { TodoToggledEvent } from "../../domain/todo-toggled.event.js";
import { TodoUpdatedEvent } from "../../domain/todo-updated.event.js";
import { TodoVisibilityChangedEvent } from "../../domain/todo-visibility-changed.event.js";
import type {
  TodoReminderSchedule,
  TodoReminderSchedulerPort,
} from "../ports/todo-reminder-scheduler.port.js";

type PublishedTodoEvent = TodoChangedEvent | TodoSeriesChangedEvent;

export interface ApplyTodoEventsDependencies {
  readonly reminderScheduler: Pick<
    TodoReminderSchedulerPort,
    "scheduleReminders" | "rescheduleReminders" | "cancelReminders"
  >;
  readonly eventPublisher: Pick<DomainEventPublisherPort, "publish">;
  readonly clock: ClockPort;
}

/**
 * Aggregate가 낸 사실을 같은 트랜잭션의 후속 작업으로 바꾼다. 활성 UoW 안에서 부른다.
 * - 리마인더: 예약·취소를 여기서 한다. 실패하면 할 일 변경도 롤백된다
 * - 다른 Context: planning.* 이벤트를 구독 큐 작업·커밋 뒤 전달로 함께 등록한다
 */
export class ApplyTodoEventsUseCase {
  readonly #dependencies: ApplyTodoEventsDependencies;

  constructor(dependencies: ApplyTodoEventsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(events: readonly DomainEvent[]): Promise<void> {
    const occurredAt = this.#dependencies.clock.now();
    // 할 일이 많아도 큐 문장이 늘지 않게 이어지는 같은 이벤트를 묶는다. 다른 이벤트 앞에서 끊어 순서를 지킨다
    for (const run of chunkBy(events, (event) => event.eventName)) {
      await this.#applyReminders(run);
    }
    const published = events.flatMap((event) => toPublishedEvent(event, occurredAt) ?? []);
    if (published.length > 0) {
      await this.#dependencies.eventPublisher.publish(published);
    }
  }

  async #applyReminders(events: readonly DomainEvent[]): Promise<void> {
    const { reminderScheduler } = this.#dependencies;
    // 새 할 일은 취소할 예약이 없다
    const created = events
      .filter((event) => event instanceof TodoCreatedEvent)
      .flatMap(toReminderSchedules);
    if (created.length > 0) {
      await reminderScheduler.scheduleReminders(created);
    }
    const rescheduled = events
      .filter((event) => event instanceof TodoRescheduledEvent)
      .flatMap(toReminderSchedules);
    if (rescheduled.length > 0) {
      await reminderScheduler.rescheduleReminders(rescheduled);
    }
    const cancelled = events.filter(clearsReminder);
    if (cancelled.length > 0) {
      await reminderScheduler.cancelReminders(
        cancelled.map(({ todoId }) => TodoId.reconstitute(todoId)),
      );
    }
  }
}

function clearsReminder(
  event: DomainEvent,
): event is TodoRescheduledEvent | TodoDeletedEvent | TodoToggledEvent | TodoUpdatedEvent {
  if (event instanceof TodoRescheduledEvent) {
    return event.scheduledTime == null;
  }
  if (event instanceof TodoToggledEvent || event instanceof TodoUpdatedEvent) {
    return event.completed;
  }
  return event instanceof TodoDeletedEvent;
}

function toReminderSchedules(
  event: TodoCreatedEvent | TodoRescheduledEvent,
): TodoReminderSchedule[] {
  if (event.scheduledTime == null) {
    return [];
  }
  return [
    {
      todoId: TodoId.reconstitute(event.todoId),
      scheduledTime: event.scheduledTime,
      reminderMinutes: event.reminderMinutes,
      userId: UserId.reconstitute(event.userId),
    },
  ];
}

function todoFact(
  eventName: TodoChangeEventName,
  event: { readonly todoId: number; readonly userId: string },
  occurredAt: Temporal.Instant,
): TodoChangedEvent {
  return new TodoChangedEvent({
    eventName,
    eventId: randomUUID(),
    occurredAt,
    todoId: event.todoId,
    userId: event.userId,
  });
}

function seriesFact(
  eventName: TodoSeriesChangeEventName,
  event: { readonly seriesId: string; readonly userId: string },
  occurredAt: Temporal.Instant,
): TodoSeriesChangedEvent {
  return new TodoSeriesChangedEvent({
    eventName,
    eventId: randomUUID(),
    occurredAt,
    seriesId: event.seriesId,
    userId: event.userId,
  });
}

function toPublishedEvent(
  event: DomainEvent,
  occurredAt: Temporal.Instant,
): PublishedTodoEvent | null {
  if (event instanceof TodoCreatedEvent) {
    return todoFact("planning.todo.created", event, occurredAt);
  }
  if (event instanceof TodoUpdatedEvent) {
    return todoFact("planning.todo.updated", event, occurredAt);
  }
  if (event instanceof TodoToggledEvent) {
    return todoFact(
      event.completed ? "planning.todo.completed" : "planning.todo.reopened",
      event,
      occurredAt,
    );
  }
  if (event instanceof TodoRescheduledEvent) {
    return todoFact("planning.todo.rescheduled", event, occurredAt);
  }
  if (event instanceof TodoCategoryChangedEvent) {
    return todoFact("planning.todo.category-changed", event, occurredAt);
  }
  if (event instanceof TodoVisibilityChangedEvent) {
    return todoFact("planning.todo.visibility-changed", event, occurredAt);
  }
  if (event instanceof TodoDeletedEvent) {
    return todoFact("planning.todo.deleted", event, occurredAt);
  }
  if (event instanceof TodoOccurrencesCreatedEvent) {
    return seriesFact("planning.todo-series.occurrences-created", event, occurredAt);
  }
  if (event instanceof TodoOccurrencesChangedEvent) {
    return seriesFact("planning.todo-series.occurrences-changed", event, occurredAt);
  }
  return null;
}
