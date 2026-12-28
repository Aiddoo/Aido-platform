import type { OAuthExchangeReadModel } from "#api/modules/identity/oauth-states/application/read-models/oauth-exchange.read-model";
import type {
  LoginReadModel,
  SocialLoginReadModel,
} from "#api/modules/identity/sessions/application/read-models/login.read-model";
import type { CurrentUserReadModel } from "#api/modules/identity/users/application/read-models/current-user.read-model";
import { createFeatureEntitlementsFixture } from "#test/fixtures/access/access-user.fixture";

import { toExchangeCodeResponse } from "../../../../oauth-states/presentation/http/v1/oauth-response.mapper.js";
import { toCurrentUserResponse } from "../../../../users/presentation/http/v1/user-account-response.mapper.js";
import { toAuthTokensResponse, toSocialAuthTokensResponse } from "./login-response.mapper.js";

describe("인증 응답 매퍼", () => {
  describe("toAuthTokensResponse", () => {
    it.each([
      { accountRestored: undefined, expected: false },
      { accountRestored: true, expected: true },
    ])(
      "계정 복구 값이 [$accountRestored]이면 [$expected]로 싣는다",
      ({ accountRestored, expected }) => {
        // Given
        const result: LoginReadModel = {
          userId: "user-789",
          userTag: "rest#1234",
          tokens: {
            accessToken: "restored-access",
            refreshToken: "restored-refresh",
            expiresIn: 3600,
          },
          sessionId: "session-restored",
          name: "복구유저",
          profileImage: null,
          accountRestored,
        };

        // When
        const response = toAuthTokensResponse(result);

        // Then
        expect(response.accountRestored).toBe(expected);
      },
    );
  });

  describe("toSocialAuthTokensResponse", () => {
    it("소셜 로그인 결과의 신규 가입 여부를 응답에 싣는다", () => {
      // Given
      const result: SocialLoginReadModel = {
        userId: "user-social",
        userTag: "soci#1234",
        tokens: {
          accessToken: "social-access",
          refreshToken: "social-refresh",
          expiresIn: 3600,
        },
        sessionId: "session-social",
        name: "소셜유저",
        profileImage: null,
        isNewUser: true,
      };

      // When
      const response = toSocialAuthTokensResponse(result);

      // Then
      expect(response).toEqual({
        userId: "user-social",
        userTag: "soci#1234",
        accessToken: "social-access",
        refreshToken: "social-refresh",
        name: "소셜유저",
        profileImage: null,
        accountRestored: false,
        isNewUser: true,
      });
    });
  });

  describe("toCurrentUserResponse", () => {
    it("현재 사용자 정보의 모든 필드를 포함한 응답으로 변환한다", () => {
      // Given
      const features = createFeatureEntitlementsFixture("PREMIUM");
      const usage = { used: 1, resetsAt: "2024-02-01T00:00:00.000Z" };
      const result: CurrentUserReadModel = {
        userId: "user-123",
        email: "test@example.com",
        sessionId: "session-456",
        role: "USER",
        userTag: "test#1234",
        status: "ACTIVE",
        emailVerifiedAt: "2024-01-01T00:00:00.000Z",
        subscriptionStatus: "FREE",
        subscriptionExpiresAt: null,
        name: "테스터",
        profileImage: "https://example.com/img.jpg",
        createdAt: "2024-01-01T00:00:00.000Z",
        providers: ["CREDENTIAL", "KAKAO"],
        premiumSource: "GRANT",
        premiumEndsAt: "2024-01-15T00:00:00.000Z",
        premiumPeriodEndsAt: "2024-01-08T00:00:00.000Z",
        willRenew: false,
        bankedPremiumDays: 7,
        premiumGrantEndedAt: null,
        premiumIsTrial: false,
        premiumPlanType: null,
        premiumBillingGraceEndsAt: null,
        isPremium: true,
        entitlements: {
          ...features,
          AI_PARSE: { ...features.AI_PARSE, ...usage },
          CHEER: { ...features.CHEER, ...usage },
          NUDGE: { ...features.NUDGE, ...usage },
        },
      };

      // When
      const response = toCurrentUserResponse(result);

      // Then
      expect(response).toEqual(result);
      expect(Object.keys(response)).toHaveLength(24);
    });
  });

  describe("toExchangeCodeResponse", () => {
    it("OAuth 코드 교환 결과를 응답으로 변환한다", () => {
      // Given
      const result: OAuthExchangeReadModel = {
        userId: "user-789",
        accessToken: "oauth-access",
        refreshToken: "oauth-refresh",
        userName: "OAuth유저",
        profileImage: "https://example.com/oauth.jpg",
        isNewUser: true,
      };

      // When
      const response = toExchangeCodeResponse(result);

      // Then
      expect(response).toEqual({
        userId: "user-789",
        accessToken: "oauth-access",
        refreshToken: "oauth-refresh",
        name: "OAuth유저",
        profileImage: "https://example.com/oauth.jpg",
        accountRestored: false,
        isNewUser: true,
      });
    });

    it("userName이 undefined면 null로 변환한다", () => {
      // Given
      const result: OAuthExchangeReadModel = {
        userId: "user-789",
        accessToken: "oauth-access",
        refreshToken: "oauth-refresh",
        isNewUser: false,
      };

      // When
      const response = toExchangeCodeResponse(result);

      // Then
      expect(response.name).toBeNull();
      expect(response.profileImage).toBeNull();
      expect(response.accountRestored).toBe(false);
    });

    it("계정 복구 시 accountRestored: true를 포함한다", () => {
      // Given
      const result: OAuthExchangeReadModel = {
        userId: "user-restored",
        accessToken: "restored-access",
        refreshToken: "restored-refresh",
        userName: "복구유저",
        accountRestored: true,
        isNewUser: false,
      };

      // When
      const response = toExchangeCodeResponse(result);

      // Then
      expect(response.accountRestored).toBe(true);
    });
  });
});
