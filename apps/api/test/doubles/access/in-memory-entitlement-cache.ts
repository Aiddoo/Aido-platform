import type { EntitlementCacheInvalidatorPort } from "#api/modules/access/feature-grants/application/ports/entitlement-cache-invalidator.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class InMemoryEntitlementCache implements EntitlementCacheInvalidatorPort {
  readonly cachedUserIds = new Set<string>();

  async invalidateEntitlements(userId: UserId): Promise<void> {
    this.cachedUserIds.delete(userId.value);
  }
}
