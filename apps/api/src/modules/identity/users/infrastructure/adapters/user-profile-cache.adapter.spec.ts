import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { createAuthCredentialFixture } from "#test/fixtures/identity/auth-credential-scenario.fixture";

import { GetCurrentUserUseCase } from "../../application/use-cases/get-current-user.use-case.js";
import {
  USER_PROFILE_CACHE_TTL_MS,
  UserProfileCacheKey,
} from "../cache/user-profile-cache.keyspace.js";
import { UserProfileCacheAdapter } from "./user-profile-cache.adapter.js";

describe("UserProfileCacheAdapter", () => {
  it.each([
    { reason: "결제 유예 필드 누락", changes: { premiumBillingGraceEndsAt: undefined } },
    { reason: "다른 사용자 ID", changes: { id: "other-user" } },
    { reason: "잘못된 이메일", changes: { email: "invalid" } },
    { reason: "태그 길이 오류", changes: { userTag: "x" } },
  ])("$reason 캐시는 다시 읽고 다음 요청에는 새 프로필을 쓴다", async ({ changes }) => {
    // Given
    const fixture = createAuthCredentialFixture();
    const store = new InMemoryCacheStore({ defaultTtlMs: USER_PROFILE_CACHE_TTL_MS, maxItems: 10 });
    const cacheService = new UserProfileCacheAdapter(store, fixture.clock);
    const useCase = new GetCurrentUserUseCase({ ...fixture, cacheService });
    const query = { userId: fixture.user.id, sessionId: "session-1", timezone: "Asia/Seoul" };
    const expected = await useCase.execute(query);
    const {
      userId,
      sessionId: _sessionId,
      isPremium: _isPremium,
      entitlements: _entitlements,
      ...profile
    } = expected;
    await store.set(UserProfileCacheKey.userProfile(userId), {
      ...profile,
      id: userId,
      name: "이전 이름",
      ...changes,
    });

    // When
    const refreshed = await useCase.execute(query);
    const cached = await useCase.execute({ ...query, sessionId: "session-2" });

    // Then
    expect(refreshed).toEqual(expected);
    expect(cached).toEqual({ ...refreshed, sessionId: "session-2" });
    expect(fixture.premiumAccessReader.requestedUserIds).toEqual([userId, userId]);
  });
});
