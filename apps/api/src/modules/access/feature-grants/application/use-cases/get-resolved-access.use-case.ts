import { USER_ROLE } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  resolveAccessSubject,
  type AccessState,
} from "../../../shared/domain/entitlement.domain-service.js";
import type { AccessStateReaderPort } from "../ports/access-state.reader.port.js";
import type { EntitlementCachePort, StoredAccess } from "../ports/entitlement-cache.port.js";
import type { ResolvedAccessReadModel } from "../read-models/resolved-access.read-model.js";

const ACCESS_READ_CONSISTENCIES = ["cached", "latest"] as const;

/**
 * cached는 권한 캐시(TTL 안에서도 끝나는 시각은 넘기지 않는다)를 읽고, latest는 활성 UoW에서 캐시 없이 다시
 * 읽는다. 잠금을 잡은 쓰기 판단은 latest를 쓴다.
 */
export type AccessReadConsistency = (typeof ACCESS_READ_CONSISTENCIES)[number];

export interface GetResolvedAccessQuery {
  readonly userId: UserId;
  readonly consistency: AccessReadConsistency;
}

export interface GetResolvedAccessDependencies {
  readonly accessStateReader: Pick<
    AccessStateReaderPort,
    "findActiveUserAccessState" | "sumFeatureGrants"
  >;
  readonly entitlementCache: Pick<EntitlementCachePort, "wrap">;
  readonly clock: ClockPort;
}

// 없는 사용자·비활성 계정은 무료 기본 한도로 판단한다
const FREE_USER_STATE: AccessState = {
  role: USER_ROLE.USER,
  subscriptionStatus: "FREE",
  accessDeadline: null,
};

export class GetResolvedAccessUseCase {
  readonly #dependencies: GetResolvedAccessDependencies;

  constructor(dependencies: GetResolvedAccessDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetResolvedAccessQuery): Promise<ResolvedAccessReadModel> {
    const { accessStateReader, entitlementCache, clock } = this.#dependencies;
    const { userId } = query;
    const readStored = async (): Promise<StoredAccess> => {
      const [state, grants] = await Promise.all([
        accessStateReader.findActiveUserAccessState(userId),
        accessStateReader.sumFeatureGrants(userId),
      ]);
      return { state, grants };
    };
    const stored = await match(query.consistency)
      .with("latest", readStored)
      .with("cached", () => entitlementCache.wrap(userId, readStored))
      .exhaustive();
    const subject = resolveAccessSubject({
      state: stored.state ?? FREE_USER_STATE,
      now: clock.now(),
    });
    return { ...subject, grants: stored.grants };
  }
}
