import { ErrorCode } from "@aido/api/errors";

import type { OAuthStatePrimitives } from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import { InMemoryOAuthStateRepository } from "#test/doubles/identity/in-memory-oauth-state.repository";
import { AUTH_CREDENTIAL_NOW } from "#test/fixtures/identity/auth-credential-scenario.fixture";
import { createOAuthStateFixture } from "#test/fixtures/identity/auth-credential.fixture";
import { createAuthOAuthFixture } from "#test/fixtures/identity/auth-oauth-scenario.fixture";

import { LoginWithOAuthTokenUseCase } from "../../../sessions/application/use-cases/login-with-oauth-token.use-case.js";
import { CompleteOAuthAuthorizationUseCase } from "./complete-oauth-authorization.use-case.js";

describe("CompleteOAuthAuthorization — 코드 교환부터 실제 로그인까지", () => {
  function given(
    provider: Parameters<CompleteOAuthAuthorizationUseCase["execute"]>[0]["provider"] = "GOOGLE",
    overrides: Partial<OAuthStatePrimitives> = {},
  ) {
    const fixture = createAuthOAuthFixture(provider, { empty: true });
    const state = createOAuthStateFixture({ provider, ...overrides });
    const oauthStateRepository = new InMemoryOAuthStateRepository([state]);
    const loginWithOAuthToken = new LoginWithOAuthTokenUseCase(fixture);
    const storedState = () => oauthStateRepository.all.find(({ id }) => id === state.id.value);
    return {
      ...fixture,
      oauthStateRepository,
      state,
      storedState,
      storedLogin: () => {
        const progress = storedState()?.progress;
        return progress?.kind === "loginReady" ? progress.login : null;
      },
      useCase: new CompleteOAuthAuthorizationUseCase({
        ...fixture,
        oauthStateRepository,
        loginWithOAuthToken,
      }),
    };
  }

  it.each(["GOOGLE", "KAKAO", "NAVER"] satisfies Array<
    Parameters<CompleteOAuthAuthorizationUseCase["execute"]>[0]["provider"]
  >)(
    "%s: 공급자 교환·검증을 각 한 번 실행하고 실제 세션과 로그인 결과를 저장한다",
    async (provider) => {
      // Given
      const fixture = given(provider, provider === "KAKAO" ? { mode: null } : {});
      const metadata = { ip: "192.0.2.30", userAgent: "웹 로그인" };
      // When
      const result = await fixture.useCase.execute({
        provider,
        code: "authorization-secret",
        state: fixture.state.state,
        metadata,
      });
      // Then
      expect(fixture.identityProvider.exchanges).toEqual([
        { code: "authorization-secret", state: fixture.state.state },
      ]);
      expect(fixture.identityProvider.verifications).toEqual([
        { token: "provider-token", nonce: undefined },
      ]);
      expect(fixture.sessionRepository.all).toHaveLength(1);
      expect(fixture.loginAttemptRepository.attempts).toMatchObject([
        { success: true, provider, ipAddress: metadata.ip, userAgent: metadata.userAgent },
      ]);
      expect(fixture.storedState()?.progress).toEqual({
        kind: "loginReady",
        exchangeCode: result.exchangeCode,
        login: {
          accessToken: expect.stringMatching(/.+/),
          refreshToken: expect.any(String),
          userId: result.userId,
          userName: result.name ?? null,
          profileImage: result.profileImage ?? null,
          accountRestored: null,
          isNewUser: true,
        },
      });
      expect(fixture.sessionRepository.all[0]?.refreshTokenHash).toBe(
        `digest:${fixture.storedLogin()?.refreshToken}`,
      );
      expect(result.redirectUri).toBe(fixture.state.redirectUri);
      expect(JSON.stringify(fixture.logger.messages)).not.toContain("authorization-secret");
    },
  );

  it("연결 모드는 신원만 저장하고 세션·사용자·로그인 감사를 만들지 않는다", async () => {
    // Given
    const fixture = given("GOOGLE", {
      mode: "link",
      initiatingUserId: "actor-user",
      redirectUri: "aido:///auth/link",
    });
    // When
    const result = await fixture.useCase.execute({
      provider: "GOOGLE",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    expect(fixture.identityProvider.exchanges).toHaveLength(1);
    expect(fixture.identityProvider.verifications).toHaveLength(1);
    expect(fixture.storedState()).toMatchObject({
      initiatingUserId: "actor-user",
      progress: {
        kind: "linkReady",
        exchangeCode: result.exchangeCode,
        providerAccountId: result.userId,
      },
    });
    expect(result).toEqual({
      exchangeCode: result.exchangeCode,
      redirectUri: "aido:///auth/link",
      userId: fixture.identityProvider.profile.id,
    });
    expect(fixture.sessionRepository.all).toEqual([]);
    expect(fixture.userRepository.all).toEqual([]);
    expect(fixture.securityLogRepository.entries).toEqual([]);
  });

  it.each(["존재하지 않는", "만료된"])(
    "%s state는 공급자 요청 전에 거부한다",
    async (description) => {
      // Given
      const fixture = given(
        "GOOGLE",
        description === "만료된" ? { expiresAt: AUTH_CREDENTIAL_NOW } : {},
      );
      // When
      const pending = fixture.useCase.execute({
        provider: "GOOGLE",
        code: "code",
        state: description === "존재하지 않는" ? "missing" : fixture.state.state,
      });
      // Then
      await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0602 });
      expect(fixture.identityProvider.exchanges).toEqual([]);
      expect(fixture.identityProvider.verifications).toEqual([]);
      expect(fixture.sessionRepository.all).toEqual([]);
    },
  );

  it("시작한 공급자와 다른 공급자의 callback은 공급자 요청 전에 거부한다", async () => {
    // Given
    const fixture = given("KAKAO", {
      provider: "GOOGLE",
      mode: "link",
      initiatingUserId: "actor-user",
    });
    // When
    const pending = fixture.useCase.execute({
      provider: "KAKAO",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0602 });
    expect(fixture.identityProvider.exchanges).toEqual([]);
    expect(fixture.storedState()?.progress).toEqual({ kind: "pending" });
  });

  it("공급자 교환 실패를 그대로 반환하고 결과 코드를 저장하지 않는다", async () => {
    // Given
    const fixture = given();
    const providerError = new Error("교환 실패");
    fixture.identityProvider.exchangeError = providerError;
    // When
    const pending = fixture.useCase.execute({
      provider: "GOOGLE",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    await expect(pending).rejects.toBe(providerError);
    expect(fixture.identityProvider.verifications).toEqual([]);
    expect(fixture.storedState()?.progress).toEqual({ kind: "pending" });
    expect(fixture.sessionRepository.all).toEqual([]);
  });

  it("빈 공급자 교환 결과는 USER_0602이고 결과 코드를 저장하지 않는다", async () => {
    // Given
    const fixture = given("GOOGLE", { mode: "link" });
    fixture.identityProvider.exchangedToken = null;
    // When
    const pending = fixture.useCase.execute({
      provider: "GOOGLE",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0602 });
    expect(fixture.identityProvider.verifications).toEqual([]);
    expect(fixture.storedState()?.progress).toEqual({ kind: "pending" });
  });

  it("이미 교환한 state에 콜백이 다시 오면 응답은 그대로 주고 교환한 행은 되살리지 않는다", async () => {
    // Given
    const progress = {
      kind: "exchanged",
      exchangeCode: "used-code",
      exchangedAt: AUTH_CREDENTIAL_NOW,
    } as const;
    const fixture = given("GOOGLE", { mode: "link", progress });
    // When
    const result = await fixture.useCase.execute({
      provider: "GOOGLE",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    expect(result.exchangeCode).not.toBe("used-code");
    expect(fixture.storedState()?.progress).toEqual(progress);
  });

  it("저장된 복귀 URI가 비어 있으면 기본 앱 주소로 응답한다", async () => {
    // Given
    const fixture = given("GOOGLE", { mode: "link", redirectUri: "" });
    // When
    const result = await fixture.useCase.execute({
      provider: "GOOGLE",
      code: "code",
      state: fixture.state.state,
    });
    // Then
    expect(result.redirectUri).toBe("aido://auth/callback");
  });

  it("웹 콜백은 브라우저 요청이라 새 가입이어도 알림을 보내지 않고 교환 결과에 새 가입을 남긴다", async () => {
    // Given
    const fixture = given("KAKAO");
    // When
    await fixture.useCase.execute({
      provider: "KAKAO",
      code: "authorization-secret",
      state: fixture.state.state,
      metadata: { ip: "192.0.2.30", userAgent: "Mozilla/5.0" },
    });
    // Then
    expect(fixture.adminEventNotifier.notifications).toEqual([]);
    expect(fixture.storedLogin()?.isNewUser).toBe(true);
  });
});
