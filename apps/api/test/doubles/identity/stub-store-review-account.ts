import type { StoreReviewAccountPort } from "#api/modules/identity/linked-accounts/application/ports/store-review-account.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class StubStoreReviewAccount implements Pick<
  StoreReviewAccountPort,
  "isStoreReviewAccount"
> {
  readonly userIds = new Set<string>();

  isStoreReviewAccount(userId: UserId): boolean {
    return this.userIds.has(userId.value);
  }
}
