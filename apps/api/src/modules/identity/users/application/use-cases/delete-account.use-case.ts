import { ACCOUNT_DELETION } from "@aido/api/vocabulary";

import { REVOKE_REASON } from "#api/modules/identity/sessions/domain/sessions.constants";
import { SECURITY_EVENT } from "#api/modules/identity/users/domain/users.constants";
import type { SessionPushDeviceReleaserPort } from "#api/modules/notification/push-devices/notification-push-devices-queries.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { toIsoString } from "#api/shared/domain/time/instant";

import type { LinkedAccountsRepositoryPort } from "../../../linked-accounts/application/ports/linked-accounts.repository.port.js";
import type { PasswordHasherPort } from "../../../linked-accounts/application/ports/password-hasher.port.js";
import type { StoreReviewAccountPort } from "../../../linked-accounts/application/ports/store-review-account.port.js";
import type { SessionCachePort } from "../../../sessions/application/ports/session-cache.port.js";
import type { SessionRepositoryPort } from "../../../sessions/application/ports/session.repository.port.js";
import type { RequestMetadata } from "../../../shared/domain/request-metadata.constants.js";
import { REQUEST_ORIGIN_DEFAULTS } from "../../../shared/domain/request-metadata.constants.js";
import type { SecurityLogRepositoryPort } from "../ports/security-log.repository.port.js";
import type { UserProfileInvalidatorPort } from "../ports/user-profile-invalidator.port.js";
import type { UserRepositoryPort } from "../ports/user.repository.port.js";
import type { AccountDeletionReadModel } from "../read-models/user-account.read-model.js";
import {
  accountDeleted,
  deletionPasswordRequired,
  invalidCredentials,
  storeReviewAccountLocked,
  userNotFound,
} from "../users.errors.js";
import { UserLogEvent } from "../users.log-events.js";

export interface DeleteAccountCommand {
  readonly userId: string;
  readonly password?: string;
  readonly reason?: string;
  readonly metadata?: RequestMetadata;
}

interface DeleteAccountDependencies {
  readonly storeReviewAccount: Pick<StoreReviewAccountPort, "isStoreReviewAccount">;
  readonly userRepository: Pick<UserRepositoryPort, "findById" | "findByIdForUpdate" | "save">;
  readonly accountRepository: Pick<LinkedAccountsRepositoryPort, "findByUserId">;
  readonly sessionRepository: Pick<SessionRepositoryPort, "revokeAllByUserId">;
  readonly passwordService: Pick<PasswordHasherPort, "verify">;
  readonly securityLogRepository: Pick<SecurityLogRepositoryPort, "create">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly cacheService: Pick<SessionCachePort, "invalidateSession">;
  readonly userProfileCache: Pick<UserProfileInvalidatorPort, "invalidateUserProfile">;
  readonly pushDevices: Pick<SessionPushDeviceReleaserPort, "releaseSessions">;
  readonly clock: ClockPort;
  readonly logger: ApplicationLoggerPort;
}

export class DeleteAccountUseCase {
  readonly #dependencies: DeleteAccountDependencies;

  constructor(dependencies: DeleteAccountDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: DeleteAccountCommand): Promise<AccountDeletionReadModel> {
    const userId = UserId.reconstitute(input.userId);
    if (this.#dependencies.storeReviewAccount.isStoreReviewAccount(userId)) {
      throw storeReviewAccountLocked(input.userId);
    }
    const user = await this.#dependencies.userRepository.findById(userId);
    if (user == null) {
      throw userNotFound(input.userId);
    }
    if (user.isDeleted()) {
      throw accountDeleted(user.id.value);
    }

    const accounts = await this.#dependencies.accountRepository.findByUserId(userId);
    if (accounts?.hasCredentialAccount()) {
      if (!input.password) {
        throw deletionPasswordRequired();
      }
      const passwordHash = accounts.passwordHash;
      if (passwordHash == null || !accounts.hasPassword()) {
        throw invalidCredentials();
      }
      const isValid = await this.#dependencies.passwordService.verify(passwordHash, input.password);
      if (!isValid) {
        throw invalidCredentials();
      }
    }

    const deletedAt = this.#dependencies.clock.now();
    const revokedSessionIds = await this.#dependencies.unitOfWork.run(async () => {
      // 비밀번호 확인은 잠금 밖에서 끝내고, 그사이 다른 요청이 탈퇴시켰는지 잠근 행으로 다시 본다
      const lockedUser = await this.#dependencies.userRepository.findByIdForUpdate(userId);
      if (lockedUser == null) {
        throw userNotFound(input.userId);
      }
      lockedUser.requestDeletion(deletedAt);
      await this.#dependencies.userRepository.save(lockedUser);
      const revokedSessionIds = await this.#dependencies.sessionRepository.revokeAllByUserId({
        userId,
        reason: REVOKE_REASON.ACCOUNT_DELETION,
        now: deletedAt,
      });
      await this.#dependencies.securityLogRepository.create({
        userId,
        event: SECURITY_EVENT.ACCOUNT_DELETION_REQUESTED,
        ipAddress: input.metadata?.ip ?? REQUEST_ORIGIN_DEFAULTS.UNKNOWN_IP,
        userAgent: input.metadata?.userAgent ?? REQUEST_ORIGIN_DEFAULTS.UNKNOWN_USER_AGENT,
        metadata: {
          reason: input.reason ?? null,
          gracePeriodDays: ACCOUNT_DELETION.GRACE_PERIOD_DAYS,
          providers: (accounts?.accounts ?? []).map((account) => account.provider),
        },
      });
      return revokedSessionIds;
    });

    await Promise.all(
      revokedSessionIds.map((sessionId) =>
        this.#dependencies.cacheService.invalidateSession(sessionId),
      ),
    );
    await this.#dependencies.pushDevices.releaseSessions(revokedSessionIds);
    await this.#dependencies.userProfileCache.invalidateUserProfile(userId);
    this.#dependencies.logger.log({
      event: UserLogEvent.ACCOUNT_DELETION_REQUESTED,
      userId: input.userId,
    });
    return {
      message: `계정이 탈퇴 처리되었습니다. ${ACCOUNT_DELETION.GRACE_PERIOD_DAYS}일 이내에 복구할 수 있습니다.`,
      deletedAt: toIsoString(deletedAt),
      gracePeriodDays: ACCOUNT_DELETION.GRACE_PERIOD_DAYS,
    };
  }
}
