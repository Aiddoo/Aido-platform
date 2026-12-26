import type { UserRole } from "@aido/api/vocabulary";

import type { AccountProvider } from "#api/modules/identity/linked-accounts/domain/linked-accounts.constants";
import { SECURITY_EVENT } from "#api/modules/identity/users/domain/users.constants";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { type SecurityLogRepositoryPort } from "../../../users/application/ports/security-log.repository.port.js";
import { type UserRepositoryPort } from "../../../users/application/ports/user.repository.port.js";
import { type LoginAttemptRepositoryPort } from "../ports/login-attempt.repository.port.js";
import type { TokenPair } from "../ports/token-issuer.port.js";
import type { CreateSessionUseCase } from "./create-session.use-case.js";

export interface IssueLoginCommand {
  userId: string;
  email: string;
  role: UserRole;
  provider: AccountProvider;
  ip: string;
  userAgent: string;
  deviceFingerprint: string;
  /** 소셜 로그인은 { provider } 메타데이터를 보안 로그에 남긴다(크레덴셜은 생략) */
  securityMetadata?: Record<string, unknown>;
}

export interface IssueLoginOutcome {
  sessionId: string;
  tokens: TokenPair;
  userTag: string;
  name: string | null;
  profileImage: string | null;
}

interface IssueLoginDependencies {
  readonly sessionService: Pick<CreateSessionUseCase, "execute">;
  readonly loginAttemptRepository: Pick<LoginAttemptRepositoryPort, "create">;
  readonly securityLogRepository: Pick<SecurityLogRepositoryPort, "create">;
  readonly userRepository: Pick<UserRepositoryPort, "findByIdWithProfile">;
  readonly clock: ClockPort;
}

/** 이메일·소셜 로그인이 함께 쓴다. 호출한 쪽의 트랜잭션에 참여하고 탈퇴 복구·캐시 정리는 호출한 쪽이 맡는다 */
export class IssueLoginUseCase {
  readonly #dependencies: IssueLoginDependencies;

  constructor(dependencies: IssueLoginDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: IssueLoginCommand): Promise<IssueLoginOutcome> {
    const userId = UserId.reconstitute(input.userId);
    const { sessionId, tokens } = await this.#dependencies.sessionService.execute({
      userId: input.userId,
      email: input.email,
      role: input.role,
      deviceFingerprint: input.deviceFingerprint,
      userAgent: input.userAgent,
      ipAddress: input.ip,
    });

    await this.#dependencies.loginAttemptRepository.create({
      email: input.email,
      provider: input.provider,
      ipAddress: input.ip,
      userAgent: input.userAgent,
      success: true,
      attemptedAt: this.#dependencies.clock.now(),
    });

    await this.#dependencies.securityLogRepository.create({
      userId,
      event: SECURITY_EVENT.LOGIN_SUCCESS,
      ipAddress: input.ip,
      userAgent: input.userAgent,
      ...(input.securityMetadata ? { metadata: input.securityMetadata } : {}),
    });

    const userWithProfile = await this.#dependencies.userRepository.findByIdWithProfile(userId);

    return {
      sessionId,
      tokens,
      userTag: userWithProfile?.userTag ?? "",
      name: userWithProfile?.profile?.name ?? null,
      profileImage: userWithProfile?.profile?.profileImage ?? null,
    };
  }
}
