import type { oAuthState } from "#api/platform/database/schema/index";
import { AUTH_FIXTURE_NOW } from "#test/fixtures/identity/session.fixture";

import { toOAuthState } from "./oauth-state-row.mapper.js";

type OAuthStateRow = typeof oAuthState.$inferSelect;

function createOAuthStateRowFixture(overrides: Partial<OAuthStateRow> = {}): OAuthStateRow {
  return {
    id: 1,
    state: "oauth-state",
    provider: "GOOGLE",
    redirectUri: "aido://auth/callback",
    mode: "login",
    initiatingUserId: null,
    codeChallenge: null,
    exchangeCode: "code",
    accessToken: "access",
    refreshToken: "refresh",
    userId: "user-id",
    userName: null,
    profileImage: null,
    accountRestored: null,
    isNewUser: null,
    createdAt: AUTH_FIXTURE_NOW,
    expiresAt: AUTH_FIXTURE_NOW.add({ minutes: 10 }),
    exchangedAt: null,
    ...overrides,
  };
}

describe("toOAuthState", () => {
  it.each<{ description: string; overrides: Partial<OAuthStateRow>; kind: string }>([
    { description: "로그인 결과가 모두 있음", overrides: {}, kind: "loginReady" },
    { description: "목적을 보내지 않은 로그인", overrides: { mode: null }, kind: "loginReady" },
    {
      description: "연결 결과",
      overrides: { mode: "link", accessToken: null, refreshToken: null },
      kind: "linkReady",
    },
    {
      description: "교환함",
      overrides: { exchangedAt: AUTH_FIXTURE_NOW, accessToken: null, refreshToken: null },
      kind: "exchanged",
    },
    { description: "교환 코드 없음", overrides: { exchangeCode: null }, kind: "pending" },
    { description: "accessToken 없음", overrides: { accessToken: null }, kind: "pending" },
    { description: "refreshToken 비어 있음", overrides: { refreshToken: "" }, kind: "pending" },
    { description: "사용자 없음", overrides: { userId: null }, kind: "pending" },
    {
      description: "연결할 계정 id 비어 있음",
      overrides: { mode: "link", userId: "" },
      kind: "pending",
    },
    {
      description: "교환 코드 없이 교환 시각만 있음",
      overrides: { exchangeCode: null, exchangedAt: AUTH_FIXTURE_NOW },
      kind: "pending",
    },
  ])("$description: [$kind]로 읽는다", ({ overrides, kind }) => {
    // Given
    const row = createOAuthStateRowFixture(overrides);

    // When
    const state = toOAuthState(row);

    // Then
    expect(state.toPrimitives().progress.kind).toBe(kind);
  });

  it("새 가입 여부가 빈 로그인 결과는 기존 사용자 로그인으로 읽는다", () => {
    // Given
    const row = createOAuthStateRowFixture({ isNewUser: null });

    // When
    const { progress } = toOAuthState(row).toPrimitives();

    // Then
    expect(progress).toMatchObject({ kind: "loginReady", login: { isNewUser: false } });
  });
});
