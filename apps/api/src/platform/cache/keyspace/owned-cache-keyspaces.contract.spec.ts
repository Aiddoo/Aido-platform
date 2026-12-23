import {
  ENTITLEMENT_CACHE_TTL_MS,
  EntitlementCacheKey,
} from "#api/modules/access/feature-grants/infrastructure/cache/entitlement-cache.keyspace";
import {
  SESSION_CACHE_TTL_MS,
  SessionCacheKey,
} from "#api/modules/identity/sessions/infrastructure/cache/session-cache.keyspace";
import {
  USER_PROFILE_CACHE_TTL_MS,
  UserProfileCacheKey,
} from "#api/modules/identity/users/infrastructure/cache/user-profile-cache.keyspace";
import {
  FRIENDSHIP_CACHE_TTL_MS,
  FriendshipCacheKey,
} from "#api/modules/social/friendships/infrastructure/cache/friendship-cache.keyspace";
describe("Context별 캐시 키 — 기존 키와 TTL 호환", () => {
  describe("TTL 상수", () => {
    it("세션 TTL은 30초이다", () => {
      // Given
      const expectedTtl = 30_000;

      // When
      const actualTtl = SESSION_CACHE_TTL_MS;

      // Then
      expect(actualTtl).toBe(expectedTtl);
    });

    it("사용자 프로필 TTL은 5분이다", () => {
      // Given
      const expectedTtl = 5 * 60_000;

      // When
      const actualTtl = USER_PROFILE_CACHE_TTL_MS;

      // Then
      expect(actualTtl).toBe(expectedTtl);
    });

    it("구독 상태 TTL은 10분이다", () => {
      // Given
      const expectedTtl = 10 * 60_000;

      // When
      const actualTtl = ENTITLEMENT_CACHE_TTL_MS;

      // Then
      expect(actualTtl).toBe(expectedTtl);
    });

    it("상호 친구 TTL은 1분이다", () => {
      // Given
      const expectedTtl = 60_000;

      // When
      const actualTtl = FRIENDSHIP_CACHE_TTL_MS.MUTUAL;

      // Then
      expect(actualTtl).toBe(expectedTtl);
    });
  });

  describe("키 빌더", () => {
    describe("session", () => {
      it("세션 키를 생성한다", () => {
        // Given
        const sessionId = "sess_123";

        // When
        const key = SessionCacheKey.session(sessionId);

        // Then
        expect(key).toBe("aido:v1:auth:session:sess_123");
      });

      it("세션 세대 키는 세션 값 키와 겹치지 않는다", () => {
        // Given
        const sessionId = "sess_123";

        // When
        const key = SessionCacheKey.sessionGeneration(sessionId);

        // Then
        expect(key).toBe("aido:v1:auth:session-generation:sess_123");
      });
    });

    describe("userProfile", () => {
      it("사용자 프로필 키를 생성한다", () => {
        // Given
        const userId = "user_1";

        // When
        const key = UserProfileCacheKey.userProfile(userId);

        // Then
        expect(key).toBe("aido:v1:auth:user-profile:user_1");
      });
    });

    describe("subscription", () => {
      it("리소스 보너스를 담는 v2 구독 상태 키를 생성한다", () => {
        // Given
        const userId = "user_1";

        // When
        const key = EntitlementCacheKey.subscription(userId);

        // Then
        expect(key).toBe("aido:v1:subscription:status:v2:user_1");
      });
    });

    describe("mutualFriend", () => {
      it("상호 친구 키를 생성한다", () => {
        // Given
        const userId = "user_1";
        const targetUserId = "user_2";

        // When
        const key = FriendshipCacheKey.mutual(userId, targetUserId);

        // Then
        expect(key).toBe("aido:v1:follow:mutual:user_1:user_2");
      });

      it("사용자 ID 순서를 유지한다", () => {
        // Given
        const userA = "user_a";
        const userB = "user_b";

        // When
        const key1 = FriendshipCacheKey.mutual(userA, userB);
        const key2 = FriendshipCacheKey.mutual(userB, userA);

        // Then
        expect(key1).toBe("aido:v1:follow:mutual:user_a:user_b");
        expect(key2).toBe("aido:v1:follow:mutual:user_b:user_a");
        expect(key1).not.toBe(key2);
      });
    });
  });
});
