import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";

import { FeatureGrantId } from "../../domain/feature-grant-id.vo.js";
import { FeatureGrant } from "../../domain/feature-grant.aggregate.js";
import type { EntitlementCacheInvalidatorPort } from "../ports/entitlement-cache-invalidator.port.js";
import type { FeatureGrantRepositoryPort } from "../ports/feature-grant.repository.port.js";
import type { FeatureGrantInput, FeatureGrantResult } from "../ports/feature-granter.port.js";

export type GrantFeatureCommand = FeatureGrantInput;

export interface GrantFeatureDependencies {
  readonly featureGrantRepository: Pick<FeatureGrantRepositoryPort, "findBySourceKey" | "save">;
  readonly entitlementCache: Pick<EntitlementCacheInvalidatorPort, "invalidateEntitlements">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly clock: ClockPort;
}

/** 기능 한도에 자리를 한 출처 키에 한 번만 더한다. 호출자의 UoW에 참여한다. */
export class GrantFeatureUseCase {
  readonly #dependencies: GrantFeatureDependencies;

  constructor(dependencies: GrantFeatureDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: GrantFeatureCommand): Promise<FeatureGrantResult> {
    const { featureGrantRepository, entitlementCache, afterCommit, clock } = this.#dependencies;
    const { userId } = command;
    const grant = FeatureGrant.create({
      id: FeatureGrantId.generate(),
      userId,
      feature: command.feature,
      quantity: command.quantity,
      sourceKey: command.sourceKey,
      now: clock.now(),
    });
    if ((await featureGrantRepository.findBySourceKey(command.sourceKey)) != null) {
      return { status: "duplicate" };
    }

    await featureGrantRepository.save(grant);
    // 늘어난 자리가 커밋된 뒤에만 캐시에 보이도록 한다
    afterCommit.register(() => entitlementCache.invalidateEntitlements(userId));
    return { status: "granted" };
  }
}
