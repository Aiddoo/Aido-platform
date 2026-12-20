import { ErrorCode } from "@aido/api/errors";

import type { LinkedAccounts } from "#api/modules/identity/linked-accounts/domain/linked-accounts.aggregate";
import { REVOKE_REASON } from "#api/modules/identity/sessions/domain/sessions.constants";
import { SECURITY_EVENT } from "#api/modules/identity/users/domain/users.constants";
import { InMemoryLinkedAccountsRepository } from "#test/doubles/identity/in-memory-linked-accounts.repository";
import {
  AUTH_CREDENTIAL_NOW,
  AUTH_CREDENTIAL_PASSWORD,
  createAuthCredentialFixture,
} from "#test/fixtures/identity/auth-credential-scenario.fixture";
import { createLinkedAccountFixture } from "#test/fixtures/identity/auth-credential.fixture";
import { createSessionFixture, createUserFixture } from "#test/fixtures/identity/session.fixture";

import { ChangePasswordUseCase } from "./change-password.use-case.js";

const newPassword = "NewPassword2!";

// 이 요청이 현재 비밀번호를 확인한 뒤 저장하기 전에 다른 기기가 먼저 비밀번호를 바꾼다
class PasswordChangedMeanwhileRepository extends InMemoryLinkedAccountsRepository {
  override async save(linkedAccounts: LinkedAccounts): Promise<boolean> {
    const otherDevice = await super.findByUserId(linkedAccounts.userId);
    if (
      otherDevice != null &&
      otherDevice.changePassword("digest:OtherDevice3!", AUTH_CREDENTIAL_NOW)
    ) {
      await super.save(otherDevice);
    }
    return super.save(linkedAccounts);
  }
}

async function givenSessions(
  fixture: ReturnType<typeof createAuthCredentialFixture>,
  sessions: readonly { readonly id: string; readonly userId: string }[],
) {
  for (const session of sessions) {
    fixture.sessionRepository.seed(createSessionFixture(session));
    fixture.cacheService.sessionIds.add(session.id);
  }
}

describe("ChangePassword — 현재 기기를 유지하는 비밀번호 변경", () => {
  it("현재 기기와 다른 사용자는 유지하고 나머지 폐기 세션 캐시만 삭제한다", async () => {
    // Given
    const fixture = createAuthCredentialFixture();
    const useCase = new ChangePasswordUseCase(fixture);
    await givenSessions(fixture, [
      { id: "current-device", userId: fixture.user.id },
      { id: "other-device", userId: fixture.user.id },
      { id: "other-user-device", userId: "other-user" },
    ]);
    const metadata = { ip: "192.0.2.11", userAgent: "현재 기기" };

    // When
    const result = await useCase.execute({
      userId: fixture.user.id,
      currentPassword: AUTH_CREDENTIAL_PASSWORD,
      newPassword,
      currentSessionId: "current-device",
      metadata,
    });

    // Then
    expect(result.message).toBe("비밀번호가 변경되었습니다.");
    expect(fixture.accountRepository.all.map((account) => account.password)).toEqual([
      `digest:${newPassword}`,
    ]);
    expect(fixture.sessionRepository.stored("other-device")?.revokedAt).toEqual(
      AUTH_CREDENTIAL_NOW,
    );
    expect(fixture.sessionRepository.revocationReasons).toEqual(
      new Map([["other-device", REVOKE_REASON.PASSWORD_CHANGED]]),
    );
    expect(fixture.cacheService.sessionIds).toEqual(
      new Set(["current-device", "other-user-device"]),
    );
    expect(fixture.pushDevices.releasedSessionIds).toEqual(["other-device"]);
    for (const sessionId of ["current-device", "other-user-device"]) {
      expect(fixture.sessionRepository.stored(sessionId)?.revokedAt).toBeNull();
    }
    expect(fixture.securityLogRepository.entries).toEqual([
      {
        userId: fixture.user.id,
        event: SECURITY_EVENT.PASSWORD_CHANGED,
        ipAddress: metadata.ip,
        userAgent: metadata.userAgent,
      },
    ]);
  });

  it("현재 세션을 지정하지 않은 기존 호출은 모든 기기를 폐기한다", async () => {
    // Given
    const fixture = createAuthCredentialFixture();
    const useCase = new ChangePasswordUseCase(fixture);
    await givenSessions(fixture, [{ id: "only-device", userId: fixture.user.id }]);

    // When
    await useCase.execute({
      userId: fixture.user.id,
      currentPassword: AUTH_CREDENTIAL_PASSWORD,
      newPassword,
    });

    // Then
    expect(fixture.sessionRepository.stored("only-device")?.revokedAt).toEqual(AUTH_CREDENTIAL_NOW);
    expect(fixture.cacheService.sessionIds.size).toBe(0);
  });

  it.each([
    ["존재하지 않는", ErrorCode.USER_0601],
    ["탈퇴한", ErrorCode.USER_0606],
    ["소셜 전용", ErrorCode.USER_0613],
    ["비밀번호가 없는", ErrorCode.USER_0613],
  ] as const)("%s 사용자의 변경은 해싱과 쓰기 이전에 거부한다", async (state, errorCode) => {
    // Given
    const fixture = createAuthCredentialFixture({
      empty: state === "존재하지 않는",
      socialOnly: state === "소셜 전용",
    });
    if (state === "탈퇴한") {
      await fixture.userRepository.save(
        createUserFixture({
          ...fixture.user,
          status: "SUSPENDED",
          deletedAt: AUTH_CREDENTIAL_NOW,
        }),
      );
    }
    const accountRepository =
      state === "비밀번호가 없는"
        ? new InMemoryLinkedAccountsRepository([
            createLinkedAccountFixture({ userId: fixture.user.id, password: null }),
          ])
        : fixture.accountRepository;
    const useCase = new ChangePasswordUseCase({ ...fixture, accountRepository });

    // When
    const pending = useCase.execute({
      userId: fixture.user.id,
      currentPassword: AUTH_CREDENTIAL_PASSWORD,
      newPassword,
    });

    // Then
    await expect(pending).rejects.toMatchObject({ errorCode });
    expect(fixture.passwordService.hashes).toEqual([]);
    expect(fixture.securityLogRepository.entries).toEqual([]);
  });

  it("현재 비밀번호가 틀리면 비밀번호·세션·캐시를 유지한다", async () => {
    // Given
    const fixture = createAuthCredentialFixture();
    const useCase = new ChangePasswordUseCase(fixture);
    await givenSessions(fixture, [{ id: "only-device", userId: fixture.user.id }]);

    // When
    const pending = useCase.execute({
      userId: fixture.user.id,
      currentPassword: "WrongPassword!",
      newPassword,
    });

    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0602 });
    expect(fixture.accountRepository.all.map((account) => account.password)).toEqual([
      `digest:${AUTH_CREDENTIAL_PASSWORD}`,
    ]);
    expect(fixture.passwordService.hashes).toEqual([]);
    expect(fixture.sessionRepository.stored("only-device")?.revokedAt).toBeNull();
    expect(fixture.cacheService.sessionIds.has("only-device")).toBe(true);
    expect(fixture.securityLogRepository.entries).toEqual([]);
  });

  it("현재 비밀번호를 확인한 뒤 다른 기기가 먼저 바꿨으면 USER_0602로 거절하고 세션을 끊지 않는다", async () => {
    // Given
    const fixture = createAuthCredentialFixture();
    const accountRepository = new PasswordChangedMeanwhileRepository(fixture.accountRepository.all);
    const useCase = new ChangePasswordUseCase({ ...fixture, accountRepository });
    await givenSessions(fixture, [{ id: "other-device", userId: fixture.user.id }]);

    // When
    const pending = useCase.execute({
      userId: fixture.user.id,
      currentPassword: AUTH_CREDENTIAL_PASSWORD,
      newPassword,
      currentSessionId: "current-device",
    });

    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0602 });
    expect(accountRepository.all.map((account) => account.password)).toEqual([
      "digest:OtherDevice3!",
    ]);
    expect(fixture.sessionRepository.stored("other-device")?.revokedAt).toBeNull();
    expect(fixture.securityLogRepository.entries).toEqual([]);
  });

  it("심사용 계정은 현재 비밀번호가 맞아도 바꾸지 않는다", async () => {
    // Given
    const fixture = createAuthCredentialFixture();
    fixture.storeReviewAccount.userIds.add(fixture.user.id);
    const useCase = new ChangePasswordUseCase(fixture);

    // When
    const pending = useCase.execute({
      userId: fixture.user.id,
      currentPassword: AUTH_CREDENTIAL_PASSWORD,
      newPassword,
    });

    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0616 });
    expect(fixture.securityLogRepository.entries).toEqual([]);
  });
});
