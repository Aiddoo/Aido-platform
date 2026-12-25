import type { EntitlementCacheInvalidatorPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { AccountProvider } from "#api/modules/identity/linked-accounts/domain/linked-accounts.constants";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { UserProfileInvalidatorPort } from "../ports/user-profile-invalidator.port.js";
import { UserLogEvent } from "../users.log-events.js";

export interface PublishAccountRestoredCommand {
  readonly userId: UserId;
  readonly provider: AccountProvider;
}

interface PublishAccountRestoredDependencies {
  readonly userProfileCache: Pick<UserProfileInvalidatorPort, "invalidateUserProfile">;
  readonly entitlementCache: Pick<EntitlementCacheInvalidatorPort, "invalidateEntitlements">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/** 되살린 트랜잭션이 커밋된 뒤에 부른다. 탈퇴 유예 중에는 권한을 무료로 캐시하므로 프로필과 함께 비운다 */
export class PublishAccountRestoredUseCase {
  readonly #dependencies: PublishAccountRestoredDependencies;

  constructor(dependencies: PublishAccountRestoredDependencies) {
    this.#dependencies = dependencies;
  }

  async execute({ userId, provider }: PublishAccountRestoredCommand): Promise<void> {
    await Promise.all([
      this.#dependencies.userProfileCache.invalidateUserProfile(userId),
      this.#dependencies.entitlementCache.invalidateEntitlements(userId),
    ]);
    this.#dependencies.logger.log({
      event: UserLogEvent.ACCOUNT_RESTORED,
      userId: userId.value,
      provider,
    });
  }
}
