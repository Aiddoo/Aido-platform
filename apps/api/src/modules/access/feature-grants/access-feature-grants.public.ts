export {
  accessUserNotFound,
  assertEntitled,
  premiumFeatureDenied,
} from "./application/feature-grants.errors.js";
export { AccessStateReaderPort } from "./application/ports/access-state.reader.port.js";
export { EntitlementCacheInvalidatorPort } from "./application/ports/entitlement-cache-invalidator.port.js";
export { EntitlementReaderPort } from "./application/ports/entitlement.reader.port.js";
export { FeatureGranterPort } from "./application/ports/feature-granter.port.js";
export {
  toFeatureQuotaReadModel,
  type FeatureQuotaReadModel,
} from "./application/read-models/feature-quota.read-model.js";
export type { UserEntitlementsReadModel } from "./application/read-models/user-entitlements.read-model.js";
export {
  calculateRemainingLimit,
  isExemptFromDormancy,
  type FeatureEntitlement,
} from "../shared/domain/entitlement.domain-service.js";
