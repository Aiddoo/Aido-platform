import { isEqualWith, omit, uniq } from "es-toolkit";

import type { ProjectPremiumAccessUseCase } from "#api/modules/billing/premium-grants/application/use-cases/project-premium-access.use-case";
import type { PremiumAccessCachePort } from "#api/modules/billing/premium-grants/billing-premium-grants.public";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import { currentJobSignal } from "#api/shared/application/job-cancellation";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { compareTemporal } from "#api/shared/domain/model/value-object";

import type { SubscriptionReconcileField } from "../../domain/store-subscription-reconcile.domain-service.js";
import type { Subscription } from "../../domain/subscription.aggregate.js";
import type { StoreSubscriptionStatusReaderPort } from "../ports/store-subscription-status.reader.port.js";
import type { SubscriptionRepositoryPort } from "../ports/subscription.repository.port.js";

export interface ReconcileStoreSubscriptionsCommand {
  readonly userId: string;
  readonly now: Temporal.Instant;
}

export interface ReconcileStoreSubscriptionsResult {
  /** 스토어 상태와 달라 고친 체인 수 */
  readonly correctedCount: number;
  readonly fields: readonly SubscriptionReconcileField[];
}

export interface ReconcileStoreSubscriptionsDependencies {
  readonly subscriptionRepository: Pick<
    SubscriptionRepositoryPort,
    "listReconcilableByUserId" | "saveAll"
  >;
  readonly statusReader: StoreSubscriptionStatusReaderPort;
  readonly userLock: Pick<UserMutationLockPort, "lockById">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly projectPremiumAccess: Pick<ProjectPremiumAccessUseCase, "execute">;
  readonly cache: PremiumAccessCachePort;
}

const UNCHANGED: ReconcileStoreSubscriptionsResult = { correctedCount: 0, fields: [] };

// 체험·갱신 안내만 보내도 updatedAt이 바뀌고, 같은 ms에 ID 없는 웹훅으로 구독이 바뀔 수도 있다
function chainStateOf(subscription: Subscription) {
  return omit(subscription.toPrimitives(), ["updatedAt"]);
}

/**
 * 웹훅은 신호로 보고 스토어 상태를 다시 읽어 사용자의 체인 행을 맞춘다. 스토어 읽기는 트랜잭션 밖에서 하고,
 * 실패하면 아무것도 바꾸지 않고 던져 잡이 다시 시도한다. 고친 것이 있을 때만 프리미엄을 다시 계산한다.
 * 결과 로그는 잡 처리기가 요약 한 건으로 남긴다.
 */
export class ReconcileStoreSubscriptionsUseCase {
  readonly #dependencies: ReconcileStoreSubscriptionsDependencies;

  constructor(dependencies: ReconcileStoreSubscriptionsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    command: ReconcileStoreSubscriptionsCommand,
  ): Promise<ReconcileStoreSubscriptionsResult> {
    const { subscriptionRepository, statusReader } = this.#dependencies;
    const { now } = command;
    const userId = UserId.reconstitute(command.userId);
    const candidates = await subscriptionRepository.listReconcilableByUserId(userId);
    if (candidates.length === 0) {
      return UNCHANGED;
    }
    const beforeReadById = new Map(
      candidates.map((candidate) => [candidate.id.value, chainStateOf(candidate)]),
    );
    currentJobSignal()?.throwIfAborted();
    const states = await statusReader.read(
      candidates.map((candidate) => candidate.storeSubscriptionId),
    );
    if (states == null || states.length === 0) {
      return UNCHANGED;
    }
    const stateByChain = new Map(states.map((state) => [state.storeSubscriptionId, state]));

    currentJobSignal()?.throwIfAborted();
    const corrections = await this.#dependencies.unitOfWork.run(async () => {
      if (!(await this.#dependencies.userLock.lockById(userId))) {
        return [];
      }
      const subscriptions = await subscriptionRepository.listReconcilableByUserId(userId);
      const changed: Subscription[] = [];
      const corrected: SubscriptionReconcileField[][] = [];
      for (const subscription of subscriptions) {
        const state = stateByChain.get(subscription.storeSubscriptionId.value);
        const previous = beforeReadById.get(subscription.id.value);
        if (state == null || !isEqualWith(previous, chainStateOf(subscription), compareTemporal)) {
          continue;
        }
        const fields = subscription.reconcileWithStore(state, now);
        if (fields.length === 0) {
          continue;
        }
        changed.push(subscription);
        corrected.push(fields);
      }
      if (changed.length > 0) {
        await subscriptionRepository.saveAll(changed);
        await this.#dependencies.projectPremiumAccess.execute({ userId, now });
      }
      return corrected;
    });

    if (corrections.length === 0) {
      return UNCHANGED;
    }
    await this.#dependencies.cache.invalidate(userId);
    return { correctedCount: corrections.length, fields: uniq(corrections.flat()) };
  }
}
