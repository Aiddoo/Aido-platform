import { SECURITY_EVENT } from "#api/modules/identity/users/domain/users.constants";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { toIsoString } from "#api/shared/domain/time/instant";

import { REQUEST_ORIGIN_DEFAULTS } from "../../../shared/domain/request-metadata.constants.js";
import type { RequestMetadata } from "../../../shared/domain/request-metadata.constants.js";
import type { SecurityLogRepositoryPort } from "../ports/security-log.repository.port.js";
import type { UserRepositoryPort } from "../ports/user.repository.port.js";
import { userNotFound } from "../users.errors.js";

export interface RestoreAccountCommand {
  readonly userId: UserId;
  readonly metadata?: RequestMetadata;
  readonly at: Temporal.Instant;
}

interface RestoreAccountDependencies {
  readonly userRepository: Pick<UserRepositoryPort, "findByIdForUpdate" | "save">;
  readonly securityLogRepository: Pick<SecurityLogRepositoryPort, "create">;
}

/** 탈퇴 유예 안의 계정이 다시 로그인하면 되살린다. 호출자가 연 UoW에 함께 커밋된다 */
export class RestoreAccountUseCase {
  readonly #dependencies: RestoreAccountDependencies;

  constructor(dependencies: RestoreAccountDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: RestoreAccountCommand): Promise<void> {
    // 로그인이 읽은 뒤 다른 요청이 되살리거나 다시 탈퇴했을 수 있어 잠근 행으로 판단한다
    const user = await this.#dependencies.userRepository.findByIdForUpdate(input.userId);
    if (user == null) {
      throw userNotFound(input.userId.value);
    }
    const { deletedAt } = user;
    if (!user.restore(input.at)) {
      return;
    }
    await this.#dependencies.userRepository.save(user);
    await this.#dependencies.securityLogRepository.create({
      userId: user.id,
      event: SECURITY_EVENT.ACCOUNT_RESTORED,
      ipAddress: input.metadata?.ip ?? REQUEST_ORIGIN_DEFAULTS.UNKNOWN_IP,
      userAgent: input.metadata?.userAgent ?? REQUEST_ORIGIN_DEFAULTS.UNKNOWN_USER_AGENT,
      metadata: {
        deletedAt: deletedAt == null ? null : toIsoString(deletedAt),
        restoredAt: toIsoString(input.at),
      },
    });
  }
}
