import { ErrorCode } from "@aido/api/errors";

import { AUTH_FIXTURE_NOW, AUTH_FIXTURE_USER_ID } from "#test/fixtures/identity/session.fixture";

import { LinkedAccountId } from "./linked-account-id.vo.js";
import type { LinkedAccountPrimitives } from "./linked-account.entity.js";
import { LinkedAccounts } from "./linked-accounts.aggregate.js";

const LATER = AUTH_FIXTURE_NOW.add({ hours: 1 });
const GOOGLE_ACCOUNT = storedAccount({ id: 1, provider: "GOOGLE", providerAccountId: "google-1" });
const PASSWORD_ACCOUNT = storedAccount({
  id: 2,
  provider: "CREDENTIAL",
  providerAccountId: AUTH_FIXTURE_USER_ID,
  passwordHash: "old-hash",
});

function storedAccount(
  account: Pick<LinkedAccountPrimitives, "id" | "provider" | "providerAccountId"> &
    Partial<LinkedAccountPrimitives>,
): LinkedAccountPrimitives {
  return {
    passwordHash: null,
    createdAt: AUTH_FIXTURE_NOW,
    updatedAt: AUTH_FIXTURE_NOW,
    ...account,
  };
}

function loaded(...accounts: LinkedAccountPrimitives[]): LinkedAccounts {
  return LinkedAccounts.reconstitute({ userId: AUTH_FIXTURE_USER_ID, accounts });
}

function linkGoogle(accounts: LinkedAccounts, providerAccountId: string): boolean {
  return accounts.link({
    id: LinkedAccountId.reconstitute(9),
    provider: "GOOGLE",
    providerAccountId,
    now: LATER,
  });
}

describe("LinkedAccounts — 로그인 수단 연결·해제", () => {
  it("새 공급자 계정을 더하고 같은 계정을 다시 연결하면 바꾸지 않는다", () => {
    // Given
    const accounts = loaded(PASSWORD_ACCOUNT);

    // When
    const linked = [linkGoogle(accounts, "google-1"), linkGoogle(accounts, "google-1")];

    // Then
    expect(linked).toEqual([true, false]);
    expect(accounts.linkedSinceLoad().map((account) => account.providerAccountId)).toEqual([
      "google-1",
    ]);
  });

  it("같은 공급자의 다른 계정은 공급자별 오류로 거절하고 원래 계정을 지킨다", () => {
    // Given
    const accounts = loaded(GOOGLE_ACCOUNT);

    // When
    const link = () => linkGoogle(accounts, "google-other");

    // Then
    expect(link).toThrow(
      expect.objectContaining({
        errorCode: ErrorCode.GOOGLE_0405,
        details: { googleId: "google-other" },
      }),
    );
    expect(accounts.toPrimitives().accounts).toEqual([GOOGLE_ACCOUNT]);
  });

  it("두 수단 중 하나는 끊지만 마지막 하나는 끊지 못한다", () => {
    // Given
    const accounts = loaded(GOOGLE_ACCOUNT, PASSWORD_ACCOUNT);

    // When
    const unlinked = accounts.unlink("GOOGLE");
    const unlinkLast = () => accounts.unlink("CREDENTIAL");

    // Then
    expect(unlinked).toBe(true);
    expect(unlinkLast).toThrow(expect.objectContaining({ errorCode: ErrorCode.USER_0610 }));
    expect(accounts.toPrimitives().accounts).toEqual([PASSWORD_ACCOUNT]);
    expect(accounts.unlinkedSinceLoad().map((account) => account.provider)).toEqual(["GOOGLE"]);
  });

  it("연결하지 않은 공급자를 끊으면 수단이 하나뿐이어도 오류 없이 바꾸지 않는다", () => {
    // Given
    const accounts = loaded(PASSWORD_ACCOUNT);

    // When
    const unlinked = accounts.unlink("KAKAO");

    // Then
    expect(unlinked).toBe(false);
    expect(accounts.toPrimitives().accounts).toEqual([PASSWORD_ACCOUNT]);
  });

  it("저장하기 전에 연결했다 끊은 계정은 지울 행으로 남기지 않는다", () => {
    // Given
    const accounts = loaded(PASSWORD_ACCOUNT);
    linkGoogle(accounts, "google-1");

    // When
    accounts.unlink("GOOGLE");

    // Then
    expect(accounts.linkedSinceLoad()).toEqual([]);
    expect(accounts.unlinkedSinceLoad()).toEqual([]);
  });
});

describe("LinkedAccounts — 비밀번호", () => {
  it("소셜 사용자는 비밀번호를 한 번만 새로 정하고, 이미 있으면 덮어쓰지 않는다", () => {
    // Given
    const accounts = loaded(GOOGLE_ACCOUNT);

    // When
    const set = ["first-hash", "second-hash"].map((passwordHash) =>
      accounts.setPassword({ id: LinkedAccountId.reconstitute(9), passwordHash, now: LATER }),
    );

    // Then
    expect(set).toEqual([true, false]);
    expect(accounts.passwordHash).toBe("first-hash");
  });

  it("비밀번호를 바꾸면 읽은 hash를 경합 기준으로 남기고, 같은 hash면 바꾸지 않는다", () => {
    // Given
    const accounts = loaded(PASSWORD_ACCOUNT);

    // When
    const changed = [
      accounts.changePassword("old-hash", LATER),
      accounts.changePassword("new-hash", LATER),
    ];

    // Then
    expect(changed).toEqual([false, true]);
    expect(accounts.passwordChangedSinceLoad()).toMatchObject({
      passwordHash: "new-hash",
      persistedPasswordHash: "old-hash",
      updatedAt: LATER,
    });
  });

  it("이메일 로그인 수단이 없으면 비밀번호 변경을 거절한다", () => {
    // Given
    const accounts = loaded(GOOGLE_ACCOUNT);

    // When
    const change = () => accounts.changePassword("new-hash", LATER);

    // Then
    expect(change).toThrow(expect.objectContaining({ errorCode: ErrorCode.USER_0613 }));
    expect(accounts.hasPassword()).toBe(false);
  });
});
