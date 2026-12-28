import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { FeatureGrants } from "../../../shared/domain/access.constants.js";
import type { AccessState } from "../../../shared/domain/entitlement.domain-service.js";

export interface StoredAccess {
  readonly state: AccessState | null;
  readonly grants: FeatureGrants;
}

export abstract class EntitlementCachePort {
  abstract wrap(userId: UserId, factory: () => Promise<StoredAccess>): Promise<StoredAccess>;
}
