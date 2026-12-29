import { uniq } from "es-toolkit";

import type { ProjectPremiumAccessUseCase } from "#api/modules/billing/premium-grants/application/use-cases/project-premium-access.use-case";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { StoreCustomerId } from "../../domain/store-customer-id.vo.js";
import {
  providerEventIdOf,
  type SubscriptionTransferredEvent,
} from "../../domain/store-subscription.event.js";
import { SubscriptionEventReceipt } from "../../domain/subscription-event-receipt.entity.js";
import type { StoreSubscriptionReconcileSchedulerPort } from "../ports/store-subscription-reconcile-scheduler.port.js";
import type { SubscriptionEventReceiptRepositoryPort } from "../ports/subscription-event-receipt.repository.port.js";
import type { SubscriptionUserReaderPort } from "../ports/subscription-user.reader.port.js";
import type { SubscriptionRepositoryPort } from "../ports/subscription.repository.port.js";
import type { SubscriptionEventOutcomeReadModel } from "../read-models/subscription-event-outcome.read-model.js";
import {
  premiumAccessSummaryOf,
  type SubscriptionEventPayloadReadModel,
  transferEventPayload,
} from "../read-models/subscription-event-payload.read-model.js";
import type { SubscriptionUserReadModel } from "../read-models/subscription-user.read-model.js";
import {
  subscriptionUserNotFound,
  subscriptionWebhookLockContended,
} from "../subscriptions.errors.js";
import { SubscriptionLockKeys } from "../subscriptions.lock-keys.js";

export type TransferSubscriptionsCommand = SubscriptionTransferredEvent;

export interface TransferSubscriptionsDependencies {
  readonly subscriptionRepository: Pick<SubscriptionRepositoryPort, "takeOverChains">;
  readonly subscriptionUserReader: Pick<
    SubscriptionUserReaderPort,
    "findFirstByStoreCustomerIds" | "listByStoreCustomerIds"
  >;
  readonly receiptRepository: SubscriptionEventReceiptRepositoryPort;
  readonly userLock: Pick<UserMutationLockPort, "lockByIds">;
  readonly mutationLock: Pick<MutationLockPort, "tryAcquire">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly projectPremiumAccess: Pick<ProjectPremiumAccessUseCase, "execute">;
  readonly reconcileScheduler: StoreSubscriptionReconcileSchedulerPort;
  readonly clock: ClockPort;
}

// 이전 이벤트에는 체인 ID가 없어 이전 소유자의 구독을 모두 옮긴다.
export class TransferSubscriptionsUseCase {
  readonly #dependencies: TransferSubscriptionsDependencies;

  constructor(dependencies: TransferSubscriptionsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(event: TransferSubscriptionsCommand): Promise<SubscriptionEventOutcomeReadModel> {
    const { subscriptionUserReader, unitOfWork } = this.#dependencies;
    const receiverAppUserIds = uniq(event.receivers);
    const receiverAppUserId = receiverAppUserIds[0] ?? "";
    const receiver = await subscriptionUserReader.findFirstByStoreCustomerIds(
      receiverAppUserIds.map((appUserId) => StoreCustomerId.reconstitute(appUserId)),
    );
    if (receiver == null) {
      throw subscriptionUserNotFound(receiverAppUserId);
    }
    const previousOwners = (
      await subscriptionUserReader.listByStoreCustomerIds(
        event.transferredFrom.map((appUserId) => StoreCustomerId.reconstitute(appUserId)),
      )
    ).filter((owner) => !owner.id.equals(receiver.id));
    const payload = await unitOfWork.run(async () => {
      await this.#lockWebhook(receiverAppUserId);
      await this.#lockUsers(receiver, previousOwners, receiverAppUserId);
      if (!(await this.#claimReceipt(event))) {
        return null;
      }
      return this.#takeOver({ event, receiver, previousOwners, receiverAppUserId });
    });
    if (payload == null) {
      return { status: "duplicate", userId: receiver.id };
    }
    return {
      status: "applied",
      userId: receiver.id,
      affectedUserIds: [receiver.id, ...previousOwners.map((owner) => owner.id)],
      payload,
    };
  }

  // 같은 앱 사용자의 웹훅은 기다리지 않고 429로 돌려 공급자가 다시 보내게 한다. 잠금은 트랜잭션이 끝나면 풀린다
  async #lockWebhook(appUserId: string): Promise<void> {
    const keys = [SubscriptionLockKeys.webhook(appUserId)];
    if (!(await this.#dependencies.mutationLock.tryAcquire(keys))) {
      throw subscriptionWebhookLockContended(appUserId);
    }
  }

  // 넘겨준·넘겨받은 사용자를 id 순으로 잠가 반대 방향 이전과 교착하지 않는다
  async #lockUsers(
    receiver: SubscriptionUserReadModel,
    previousOwners: readonly SubscriptionUserReadModel[],
    receiverAppUserId: string,
  ): Promise<void> {
    const locked = await this.#dependencies.userLock.lockByIds([
      receiver.id,
      ...previousOwners.map((owner) => owner.id),
    ]);
    if (!locked.has(receiver.id.value)) {
      throw subscriptionUserNotFound(receiverAppUserId);
    }
  }

  // 처리 원장은 업무 변경과 함께 커밋한다. 실패한 트랜잭션은 다시 처리할 수 있다
  async #claimReceipt(event: SubscriptionTransferredEvent): Promise<boolean> {
    const eventId = providerEventIdOf(event);
    if (eventId == null) {
      return true;
    }
    return this.#dependencies.receiptRepository.claim(
      SubscriptionEventReceipt.create({
        provider: event.provider,
        eventId,
        eventType: event.providerEventType,
        environment: event.environment,
        now: this.#dependencies.clock.now(),
      }),
    );
  }

  // 옮겨 받은 스토어 행과 보상 기간을 함께 보고 다시 계산해 보상 기간이 구독을 덮지 않게 한다
  async #takeOver(params: {
    readonly event: SubscriptionTransferredEvent;
    readonly receiver: SubscriptionUserReadModel;
    readonly previousOwners: readonly SubscriptionUserReadModel[];
    readonly receiverAppUserId: string;
  }): Promise<SubscriptionEventPayloadReadModel> {
    const { subscriptionRepository, projectPremiumAccess, reconcileScheduler, clock } =
      this.#dependencies;
    const { event, receiver, previousOwners, receiverAppUserId } = params;
    const now = clock.now();
    await subscriptionRepository.takeOverChains(
      previousOwners.map((owner) => owner.id),
      receiver.id,
      now,
    );
    await reconcileScheduler.schedule(receiver.id, now);
    const { access } = await projectPremiumAccess.execute({ userId: receiver.id, now });
    for (const owner of previousOwners) {
      await projectPremiumAccess.execute({ userId: owner.id, now });
    }
    return {
      ...transferEventPayload(receiver, event, receiverAppUserId),
      premium: premiumAccessSummaryOf(access),
    };
  }
}
