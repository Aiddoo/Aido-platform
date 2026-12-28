import type { OAuthStateProgress } from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import {
  createOAuthLoginResultFixture,
  createOAuthStateFixture,
} from "#test/fixtures/identity/auth-credential.fixture";
import { AUTH_FIXTURE_NOW } from "#test/fixtures/identity/session.fixture";

import { ProviderAccountId } from "../../linked-accounts/domain/provider-account-id.vo.js";
import { codeChallengeOf } from "./pkce.domain-service.js";

const LOGIN = createOAuthLoginResultFixture();
const LOGIN_READY = { kind: "loginReady", exchangeCode: "code", login: LOGIN } as const;
const EXCHANGED = {
  kind: "exchanged",
  exchangeCode: "code",
  exchangedAt: AUTH_FIXTURE_NOW,
} as const;
const ACCOUNT_ID = ProviderAccountId.reconstitute("provider-account");
const CODE_VERIFIER = "v".repeat(43);

describe("OAuthState", () => {
  it.each(["login", null] as const)(
    "목적 %s: 콜백 결과를 받아 한 번만 내주고 토큰을 버린다",
    (mode) => {
      // Given
      const state = createOAuthStateFixture({ mode });

      // When
      const completed = state.completeLogin("code", LOGIN);
      const first = state.exchange({ codeVerifier: null, now: AUTH_FIXTURE_NOW });
      const again = state.exchange({ codeVerifier: null, now: AUTH_FIXTURE_NOW });

      // Then
      expect({ completed, first, again }).toEqual({
        completed: true,
        first: { kind: "login", login: LOGIN },
        again: null,
      });
      expect(state.toPrimitives().progress).toEqual(EXCHANGED);
    },
  );

  it("연결 목적은 공급자 계정 id를 한 번만 내준다", () => {
    // Given
    const state = createOAuthStateFixture({ mode: "link" });

    // When
    const completed = state.completeLink("code", ACCOUNT_ID);
    const first = state.exchange({ codeVerifier: null, now: AUTH_FIXTURE_NOW });
    const again = state.exchange({ codeVerifier: null, now: AUTH_FIXTURE_NOW });

    // Then
    expect({ completed, first, again }).toEqual({
      completed: true,
      first: { kind: "link", providerAccountId: "provider-account" },
      again: null,
    });
  });

  it("교환 전에 콜백이 다시 오면 새 코드로 바꾼다", () => {
    // Given
    const state = createOAuthStateFixture({ progress: LOGIN_READY });

    // When
    const completed = state.completeLogin("new-code", LOGIN);

    // Then
    expect(completed).toBe(true);
    expect(state.toPrimitives().progress).toEqual({ ...LOGIN_READY, exchangeCode: "new-code" });
  });

  it("다른 목적의 결과는 받지 않는다", () => {
    // Given
    const login = createOAuthStateFixture({ mode: "login" });
    const link = createOAuthStateFixture({ mode: "link" });

    // When
    const completed = [login.completeLink("code", ACCOUNT_ID), link.completeLogin("code", LOGIN)];

    // Then
    expect(completed).toEqual([false, false]);
    expect([login, link].map((state) => state.toPrimitives().progress.kind)).toEqual([
      "pending",
      "pending",
    ]);
  });

  it("이미 교환한 state는 늦은 콜백으로 되살아나지 않는다", () => {
    // Given
    const login = createOAuthStateFixture({ progress: EXCHANGED });
    const link = createOAuthStateFixture({ mode: "link", progress: EXCHANGED });

    // When
    const completed = [login.completeLogin("late", LOGIN), link.completeLink("late", ACCOUNT_ID)];

    // Then
    expect(completed).toEqual([false, false]);
    expect([login, link].map((state) => state.toPrimitives().progress)).toEqual([
      EXCHANGED,
      EXCHANGED,
    ]);
  });

  it.each<{ description: string; progress: OAuthStateProgress; expiresInMs: number }>([
    { description: "콜백 전", progress: { kind: "pending" }, expiresInMs: 1 },
    { description: "만료 시각과 같은 순간", progress: LOGIN_READY, expiresInMs: 0 },
  ])("[$description]에는 교환하지 않는다", ({ progress, expiresInMs }) => {
    // Given
    const state = createOAuthStateFixture({
      progress,
      expiresAt: AUTH_FIXTURE_NOW.add({ milliseconds: expiresInMs }),
    });

    // When
    const exchanged = state.exchange({ codeVerifier: null, now: AUTH_FIXTURE_NOW });

    // Then
    expect(exchanged).toBeNull();
    expect(state.toPrimitives().progress).toEqual(progress);
  });

  it.each([
    { started: "challenge 있음", sent: "맞는 verifier", verifier: CODE_VERIFIER, accepted: true },
    { started: "challenge 있음", sent: "다른 verifier", verifier: "x".repeat(43), accepted: false },
    { started: "challenge 있음", sent: "verifier 없음", verifier: null, accepted: false },
    { started: "challenge 없음", sent: "verifier 있음", verifier: CODE_VERIFIER, accepted: false },
  ])("$started, $sent: 교환 $accepted", ({ started, verifier, accepted }) => {
    // Given
    const state = createOAuthStateFixture({
      codeChallenge: started === "challenge 있음" ? codeChallengeOf(CODE_VERIFIER) : null,
      progress: LOGIN_READY,
    });

    // When
    const exchanged = state.exchange({ codeVerifier: verifier, now: AUTH_FIXTURE_NOW });

    // Then
    expect(exchanged != null).toBe(accepted);
    expect(state.toPrimitives().progress.kind).toBe(accepted ? "exchanged" : "loginReady");
  });

  it("연결은 시작한 사용자만 받고, 시작한 사용자가 빈 옛 앱의 연결은 누구나 받는다", () => {
    // Given
    const owned = createOAuthStateFixture({ mode: "link", initiatingUserId: "owner" });
    const legacy = createOAuthStateFixture({ mode: "link", initiatingUserId: null });
    const login = createOAuthStateFixture({ mode: "login", initiatingUserId: "owner" });

    // When
    const byOwner = [owned, legacy, login].map((state) => state.canLinkFor("owner"));
    const byOther = [owned, legacy, login].map((state) => state.canLinkFor("other"));

    // Then
    expect({ byOwner, byOther }).toEqual({
      byOwner: [true, true, false],
      byOther: [false, true, false],
    });
  });
});
