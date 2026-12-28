import type { FeatureGrants } from "../../../shared/domain/access.constants.js";
import type { AccessState } from "../../../shared/domain/entitlement.domain-service.js";

export interface AccessSnapshotReadModel {
  readonly state: AccessState | null;
  readonly grants: FeatureGrants;
}
