import type { SupportedLocale, UserRole } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import { LinkedAccounts } from "#api/modules/identity/linked-accounts/domain/linked-accounts.aggregate";
import type { AccountProvider } from "#api/modules/identity/linked-accounts/domain/linked-accounts.constants";
import { oauthAccountLinkConflict } from "#api/modules/identity/shared/domain/identity.errors";
import type { UserStatus } from "#api/modules/identity/users/domain/users.constants";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { type LinkedAccountsRepositoryPort } from "../../../linked-accounts/application/ports/linked-accounts.repository.port.js";
import { User } from "../../domain/user.aggregate.js";
import { type RetentionEnrollerPort } from "../ports/retention-enroller.port.js";
import type {
  ProvisioningConsent,
  UserProvisioningSeederPort,
} from "../ports/user-provisioning-seeder.port.js";
import { type UserRepositoryPort } from "../ports/user.repository.port.js";
import type { IssueUserTagUseCase } from "./issue-user-tag.use-case.js";

type ProvisionAccount =
  | { kind: "credential"; hashedPassword: string }
  | { kind: "oauth"; provider: AccountProvider; providerAccountId: string };

export interface ProvisionUserCommand {
  email: string;
  status: UserStatus;
  /** 소셜은 가입 시각에 인증됨, 크레덴셜은 비운다(이메일 인증 대기) */
  emailVerifiedAt?: Temporal.Instant;
  account: ProvisionAccount;
  profile: { name?: string; profileImage?: string };
  /** 동의한 약관 버전(TERMS_VERSION.CURRENT)은 약관에 동의하지 않았으면 비운다 */
  consent: ProvisioningConsent;
  /** 가입 요청의 앱 언어. 기본 카테고리 이름에 쓴다. */
  locale: SupportedLocale;
}

export interface ProvisionedUser {
  readonly id: string;
  readonly email: string;
  readonly userTag: string;
  readonly role: UserRole;
}

interface ProvisionUserDependencies {
  readonly userRepository: Pick<UserRepositoryPort, "save" | "createProfile">;
  readonly issueUserTag: Pick<IssueUserTagUseCase, "execute">;
  readonly accountRepository: Pick<LinkedAccountsRepositoryPort, "nextId" | "save">;
  readonly seeder: UserProvisioningSeederPort;
  readonly retentionEnroller: Pick<RetentionEnrollerPort, "enrollNewUser">;
  readonly clock: ClockPort;
}

/** 이메일·소셜 가입이 함께 쓴다. 호출한 쪽의 트랜잭션에 참여하고 보안 로그·인증 코드·세션 발급은 호출한 쪽이 맡는다 */
export class ProvisionUserUseCase {
  readonly #dependencies: ProvisionUserDependencies;

  constructor(dependencies: ProvisionUserDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: ProvisionUserCommand): Promise<ProvisionedUser> {
    const { userRepository, issueUserTag, clock } = this.#dependencies;
    const user = User.create({
      id: UserId.generate(),
      email: input.email,
      userTag: await issueUserTag.execute(),
      status: input.status,
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      now: clock.now(),
    });
    await userRepository.save(user);

    await this.#linkFirstAccount(user.id, input.account);

    await this.#dependencies.userRepository.createProfile(user.id, input.profile);

    await this.#dependencies.seeder.seedDefaultSettings(user.id, input.consent);

    await this.#dependencies.seeder.seedDefaultCategories(user.id, input.locale);

    // 신규 User 생성 경로에만 존재한다. 기존 로그인/인증 경로는 호출하지 않는다.
    await this.#dependencies.retentionEnroller.enrollNewUser(user.id, input.status === "ACTIVE");

    return { id: user.id.value, email: user.email, userTag: user.userTag, role: user.role };
  }

  async #linkFirstAccount(userId: UserId, account: ProvisionAccount): Promise<void> {
    const { accountRepository, clock } = this.#dependencies;
    const accounts = LinkedAccounts.create(userId);
    const id = await accountRepository.nextId();
    const now = clock.now();
    match(account)
      .with({ kind: "credential" }, ({ hashedPassword }) =>
        accounts.setPassword({ id, passwordHash: hashedPassword, now }),
      )
      .with({ kind: "oauth" }, ({ provider, providerAccountId }) =>
        accounts.link({ id, provider, providerAccountId, now }),
      )
      .exhaustive();
    // 새 사용자라 공급자 계정 유일 제약에만 걸린다. 먼저 커밋한 같은 첫 로그인을 부르는 쪽이 다시 읽는다
    if (!(await accountRepository.save(accounts))) {
      throw oauthAccountLinkConflict();
    }
  }
}
