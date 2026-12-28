import { EventEmitter2 } from "@nestjs/event-emitter";
import { z } from "zod";

import {
  AfterCommitTaskRegistryPort,
  type AfterCommitTask,
} from "#api/shared/application/ports/after-commit-task.registry.port";
import {
  defineEventSubscription,
  type PublishedDomainEvent,
} from "#api/shared/application/ports/domain-event-publisher.port";
import { defineQueue } from "#api/shared/application/ports/job-queue.port";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";

import { EventSubscriptionCatalog } from "./event-subscription.catalog.js";
import { FanOutDomainEventPublisher } from "./fan-out-domain-event.publisher.js";

class RecordingAfterCommitTasks extends AfterCommitTaskRegistryPort {
  readonly tasks: AfterCommitTask[] = [];

  readonly coalesceKeys: (string | undefined)[] = [];

  register(task: AfterCommitTask, coalesceKey?: string): void {
    this.tasks.push(task);
    this.coalesceKeys.push(coalesceKey);
  }
}

const payloadSchema = z.object({ memoId: z.string() });
const ACTIVITY_QUEUE = defineQueue({
  name: "activity.v1",
  payloadSchema,
  retry: {
    retryLimit: 1,
    retryDelaySeconds: 1,
    retryBackoff: false,
    expireInSeconds: 60,
    retentionSeconds: 60,
    deleteAfterSeconds: 60,
  },
  worker: { localConcurrency: 1, pollingIntervalSeconds: 2 },
});
const ACTIVITY = defineEventSubscription({
  name: "social.memo-activity",
  eventName: "notes.memo.pinned",
  delivery: "durable",
  payloadSchema,
  queue: ACTIVITY_QUEUE,
});

function memoPinned(payload: Record<string, unknown>, eventId = "event-1"): PublishedDomainEvent {
  return {
    eventName: "notes.memo.pinned",
    eventId,
    occurredAt: Temporal.Instant.from("2026-11-10T00:00:00Z"),
    toPayload: () => payload,
  };
}

function createPublisher(jobQueue: InMemoryJobQueue) {
  const eventEmitter = new EventEmitter2();
  return new FanOutDomainEventPublisher(
    new EventSubscriptionCatalog([ACTIVITY]),
    jobQueue,
    new RecordingAfterCommitTasks(),
    eventEmitter,
  );
}

describe("FanOutDomainEventPublisher — 구독별 전달", () => {
  it("같은 큐의 서로 다른 이벤트는 순서대로 남기고 중복 이벤트는 한 번만 넣는다", async () => {
    // Given
    const jobQueue = new InMemoryJobQueue();

    // When
    await createPublisher(jobQueue).publish([
      memoPinned({ memoId: "memo-1" }),
      memoPinned({ memoId: "memo-2" }, "event-2"),
      memoPinned({ memoId: "memo-1" }),
    ]);

    // Then
    expect(jobQueue.jobsIn(ACTIVITY_QUEUE)).toEqual([
      {
        queue: "activity.v1",
        payload: { memoId: "memo-1" },
        options: { idempotencyKey: "event-1:social.memo-activity" },
      },
      {
        queue: "activity.v1",
        payload: { memoId: "memo-2" },
        options: { idempotencyKey: "event-2:social.memo-activity" },
      },
    ]);
  });

  it("뒤의 이벤트가 잘못되면 앞선 작업과 커밋 후 전달도 등록하지 않는다", async () => {
    // Given
    const jobQueue = new InMemoryJobQueue();
    const registry = new RecordingAfterCommitTasks();
    const onPinned = defineEventSubscription({
      name: "notes.invalidate",
      eventName: "notes.memo.pinned",
      delivery: "after-commit",
      payloadSchema,
    });
    const publisher = new FanOutDomainEventPublisher(
      new EventSubscriptionCatalog([ACTIVITY, onPinned]),
      jobQueue,
      registry,
      new EventEmitter2(),
    );

    // When
    const publishing = publisher.publish([
      memoPinned({ memoId: "memo-1" }),
      memoPinned({ memoId: 42 }, "event-2"),
    ]);

    // Then
    await expect(publishing).rejects.toThrow(z.ZodError);
    expect(jobQueue.jobs).toEqual([]);
    expect(registry.tasks).toEqual([]);
  });
});

describe("FanOutDomainEventPublisher — after-commit 합치기 key", () => {
  it("두 구독이 같은 원래 key를 돌려줘도 구독 이름을 붙여 서로의 작업을 합치지 않는다", async () => {
    // Given
    const registry = new RecordingAfterCommitTasks();
    const subscribe = (name: string) =>
      defineEventSubscription({
        name,
        eventName: "notes.memo.pinned",
        delivery: "after-commit",
        payloadSchema,
        coalesce: { key: () => "same-key" },
      });
    const publisher = new FanOutDomainEventPublisher(
      new EventSubscriptionCatalog([subscribe("insights.cache-a"), subscribe("insights.cache-b")]),
      new InMemoryJobQueue(),
      registry,
      new EventEmitter2(),
    );

    // When
    await publisher.publish([memoPinned({ memoId: "memo-1" })]);

    // Then
    expect(registry.coalesceKeys).toEqual([
      "insights.cache-a:same-key",
      "insights.cache-b:same-key",
    ]);
  });
});

describe("FanOutDomainEventPublisher — after-commit 합치기 namespace", () => {
  it("namespace를 함께 쓰는 구독은 이벤트 이름이 달라도 같은 합치기 key를 낸다", async () => {
    // Given
    const registry = new RecordingAfterCommitTasks();
    const subscribe = (eventName: string) =>
      defineEventSubscription({
        name: `insights.cache:${eventName}`,
        eventName,
        delivery: "after-commit",
        payloadSchema,
        coalesce: { namespace: "insights.cache", key: ({ memoId }) => memoId },
      });
    const publisher = new FanOutDomainEventPublisher(
      new EventSubscriptionCatalog([
        subscribe("notes.memo.pinned"),
        subscribe("notes.memo.edited"),
      ]),
      new InMemoryJobQueue(),
      registry,
      new EventEmitter2(),
    );

    // When
    await publisher.publish([
      memoPinned({ memoId: "memo-1" }),
      { ...memoPinned({ memoId: "memo-1" }), eventName: "notes.memo.edited", eventId: "event-2" },
    ]);

    // Then
    expect(registry.coalesceKeys).toEqual(["insights.cache:memo-1", "insights.cache:memo-1"]);
  });
});

describe("EventSubscriptionCatalog — 구독 목록", () => {
  it("구독 이름이 겹치면 멱등 key가 충돌하므로 조립 때 실패한다", () => {
    // When
    const build = () => new EventSubscriptionCatalog([ACTIVITY, { ...ACTIVITY }]);

    // Then
    expect(build).toThrow("Duplicate event subscription name: social.memo-activity");
  });
});
