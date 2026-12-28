import { Injectable, Logger } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";

import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";
import {
  type AfterCommitTask,
  AfterCommitTaskRegistryPort,
} from "#api/shared/application/ports/after-commit-task.registry.port";
import {
  DomainEventPublisherPort,
  type AfterCommitEventSubscription,
  type PublishedDomainEvent,
} from "#api/shared/application/ports/domain-event-publisher.port";
import {
  type EnqueueManyJob,
  JobQueuePort,
  type QueueDefinition,
} from "#api/shared/application/ports/job-queue.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";

import { EventSubscriptionCatalog } from "./event-subscription.catalog.js";

// 합치기 key가 구독끼리 겹쳐 다른 일이 사라지지 않게 namespace(기본은 구독 이름)를 앞에 붙인다
function coalesceKeyOf<TPayload extends object>(
  subscription: AfterCommitEventSubscription<TPayload>,
  payload: TPayload,
): string | undefined {
  if (subscription.coalesce == null) {
    return undefined;
  }
  const namespace = subscription.coalesce.namespace ?? subscription.name;
  return `${namespace}:${subscription.coalesce.key(payload)}`;
}

// pg-boss 내장 publish/subscribe는 구독 조회가 트랜잭션 밖이고 구독자별 결정적 id를 못 써 코드 레지스트리로 나눠 보낸다
@Injectable()
export class FanOutDomainEventPublisher extends DomainEventPublisherPort {
  readonly #logger = new Logger(FanOutDomainEventPublisher.name);
  readonly #catalog: EventSubscriptionCatalog;
  readonly #jobQueue: Pick<JobQueuePort, "enqueueMany">;
  readonly #afterCommit: AfterCommitTaskRegistryPort;
  readonly #eventEmitter: Pick<EventEmitter2, "emitAsync">;

  constructor(
    catalog: EventSubscriptionCatalog,
    jobQueue: JobQueuePort,
    afterCommit: AfterCommitTaskRegistryPort,
    eventEmitter: EventEmitter2,
  ) {
    super();
    this.#catalog = catalog;
    this.#jobQueue = jobQueue;
    this.#afterCommit = afterCommit;
    this.#eventEmitter = eventEmitter;
  }

  async publish(events: readonly PublishedDomainEvent[]): Promise<void> {
    const byQueue = new Map<QueueDefinition<object>, EnqueueManyJob<object>[]>();
    const afterCommit: { task: AfterCommitTask; key: string | undefined }[] = [];
    for (const event of events) {
      const subscriptions = this.#catalog.subscriptionsFor(event.eventName);
      if (subscriptions.length === 0) {
        continue;
      }
      const payload = event.toPayload();
      for (const subscription of subscriptions) {
        // 발행 쪽에서 먼저 parse해 계약이 어긋나면 트랜잭션째 실패시킨다
        const parsed = subscription.payloadSchema.parse(payload);
        if (subscription.delivery === "durable") {
          byQueue
            .getOrInsertComputed(subscription.queue, () => [])
            .push({
              payload: parsed,
              idempotencyKey: `${event.eventId}:${subscription.name}`,
            });
        } else {
          afterCommit.push({
            task: () => this.#deliverAfterCommit(event, subscription, parsed),
            key: coalesceKeyOf(subscription, parsed),
          });
        }
      }
    }

    // 트랜잭션 밖에서는 register가 바로 실행되므로 검증과 영속 작업 등록을 먼저 마친다.
    for (const [queue, jobs] of byQueue) {
      await this.#jobQueue.enqueueMany(queue, jobs);
    }
    for (const { task, key } of afterCommit) {
      this.#afterCommit.register(task, key);
    }
  }

  async #deliverAfterCommit(
    event: PublishedDomainEvent,
    subscription: AfterCommitEventSubscription<object>,
    payload: object,
  ): Promise<void> {
    try {
      await this.#eventEmitter.emitAsync(subscription.name, payload);
    } catch (error) {
      this.#logger.error({
        event: PlatformLogEvent.DOMAIN_EVENT_PUBLISH_FAILED,
        eventName: event.eventName,
        subscription: subscription.name,
        errorType: toErrorType(error),
      });
    }
  }
}
