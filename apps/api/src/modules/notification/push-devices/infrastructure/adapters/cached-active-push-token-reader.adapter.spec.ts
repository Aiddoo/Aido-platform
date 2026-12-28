import { z } from "zod";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryPushTokenRepository } from "#test/doubles/notification/in-memory-push-token.repository";
import { InspectableCacheStore } from "#test/doubles/platform/inspectable-cache-store";
import { createPushTokenFixture } from "#test/fixtures/notification/push-token.fixture";

import { PushTokenCacheAdapter } from "../cache/push-token-cache.adapter.js";
import { PUSH_TOKEN_CACHE_TTL_MS, PushTokenCacheKey } from "../cache/push-token-cache.keyspace.js";
import { CachedActivePushTokenReaderAdapter } from "./cached-active-push-token-reader.adapter.js";

const TOKENS_SCHEMA = z.array(
  z.object({
    token: z.string(),
    channel: z.literal("EXPO"),
    platform: z.enum(["IOS", "ANDROID"]),
    appVersion: z.string().nullable(),
  }),
);

function expoToken(
  token: string,
  appVersion: string | null = null,
  platform: "IOS" | "ANDROID" = "IOS",
) {
  return { token, channel: "EXPO", platform, appVersion } as const;
}

function createFixture(tokens: Parameters<typeof createPushTokenFixture>[0][] = []) {
  const cache = new InspectableCacheStore({ defaultTtlMs: 60_000, maxItems: 100 });
  const pushTokenRepository = new InMemoryPushTokenRepository(
    tokens.map((overrides, index) => createPushTokenFixture({ id: index + 1, ...overrides })),
  );
  const reader = new CachedActivePushTokenReaderAdapter(pushTokenRepository, cache);
  return { cache, pushTokenRepository, reader };
}

describe("CachedActivePushTokenReaderAdapter - 활성 푸시 토큰 cache-aside", () => {
  it("단건 캐시 미스는 활성 토큰만 최근 갱신순으로 읽어 토큰 TTL로 캐시한다", async () => {
    // Given
    const userId = "user-single";
    const { cache, reader } = createFixture([
      {
        userId,
        deviceId: "ios_device-old",
        token: "ExponentPushToken[second]",
        updatedAt: Temporal.Instant.from("2026-11-09T00:00:00Z"),
      },
      {
        userId,
        deviceId: "ios_device-new",
        token: "ExponentPushToken[first]",
        updatedAt: Temporal.Instant.from("2026-11-10T00:00:00Z"),
      },
      { userId, deviceId: "ios_device-off", token: "ExponentPushToken[off]", isActive: false },
    ]);

    // When
    const result = await reader.listByUserId(UserId.reconstitute(userId));

    // Then
    const key = PushTokenCacheKey.pushTokens(userId);
    expect(result).toEqual([
      expoToken("ExponentPushToken[first]"),
      expoToken("ExponentPushToken[second]"),
    ]);
    await expect(cache.get(key, TOKENS_SCHEMA)).resolves.toEqual(result);
    expect(await cache.ttl(key)).toBeGreaterThan(PUSH_TOKEN_CACHE_TTL_MS.PUSH_TOKENS - 1000);
    expect(await cache.ttl(key)).toBeLessThanOrEqual(PUSH_TOKEN_CACHE_TTL_MS.PUSH_TOKENS);
  });

  it("단건 캐시 히트는 저장소를 조회하지 않는다", async () => {
    // Given
    const userId = "user-cached";
    const { cache, reader } = createFixture([{ userId, token: "ExponentPushToken[db]" }]);
    await cache.set(PushTokenCacheKey.pushTokens(userId), [expoToken("ExponentPushToken[cached]")]);

    // When
    const result = await reader.listByUserId(UserId.reconstitute(userId));

    // Then
    expect(result).toEqual([expoToken("ExponentPushToken[cached]")]);
  });

  it("배치는 캐시 누락 사용자만 한 번에 조회하고 묶음 발송이 공용 LRU를 밀어내지 않도록 캐시에 쓰지 않는다", async () => {
    // Given
    const cachedUserId = "user-cached";
    const loadedUserId = "user-loaded";
    const tokenlessUserId = "user-tokenless";
    const { cache, pushTokenRepository, reader } = createFixture([
      { userId: cachedUserId, deviceId: "ios_device-c", token: "ExponentPushToken[db-only]" },
      {
        userId: loadedUserId,
        deviceId: "ios_device-1",
        token: "ExponentPushToken[loaded-first]",
      },
      {
        userId: loadedUserId,
        deviceId: "ios_device-2",
        token: "ExponentPushToken[loaded-second]",
      },
    ]);
    await cache.set(PushTokenCacheKey.pushTokens(cachedUserId), [
      expoToken("ExponentPushToken[cached]"),
    ]);
    const findActive = vi.spyOn(pushTokenRepository, "listActivePushTokensByUsers");

    // When
    const result = await reader.listByUserIds([
      UserId.reconstitute(cachedUserId),
      UserId.reconstitute(loadedUserId),
      UserId.reconstitute(tokenlessUserId),
    ]);

    // Then
    expect(findActive).toHaveBeenCalledExactlyOnceWith([
      UserId.reconstitute(loadedUserId),
      UserId.reconstitute(tokenlessUserId),
    ]);
    expect([...result]).toEqual([
      [cachedUserId, [expoToken("ExponentPushToken[cached]")]],
      [
        loadedUserId,
        [
          expoToken("ExponentPushToken[loaded-first]"),
          expoToken("ExponentPushToken[loaded-second]"),
        ],
      ],
    ]);
    expect(result.has(tokenlessUserId)).toBe(false);
    const missedKeys = [loadedUserId, tokenlessUserId].map((userId) =>
      PushTokenCacheKey.pushTokens(userId),
    );
    await expect(cache.mget(missedKeys, TOKENS_SCHEMA)).resolves.toEqual([undefined, undefined]);
  });

  it("토큰을 읽는 동안 등록·해제가 커밋해 무효화되면 읽은 토큰을 캐시에 남기지 않는다", async () => {
    // Given
    const userId = "user-racing";
    const { cache, pushTokenRepository, reader } = createFixture([
      { userId, token: "ExponentPushToken[before-commit]" },
    ]);
    const invalidator = new PushTokenCacheAdapter(cache);
    const findTokens = pushTokenRepository.listPushTokensByUser.bind(pushTokenRepository);
    vi.spyOn(pushTokenRepository, "listPushTokensByUser").mockImplementationOnce(async (query) => {
      const stale = await findTokens(query);
      await invalidator.invalidatePushTokens([UserId.reconstitute(userId)]);
      return stale;
    });

    // When
    await reader.listByUserId(UserId.reconstitute(userId));

    // Then
    await expect(
      cache.get(PushTokenCacheKey.pushTokens(userId), TOKENS_SCHEMA),
    ).resolves.toBeUndefined();
  });

  it("배치 캐시 히트는 빈 토큰 배열을 유지하면서 저장소와 캐시 쓰기를 생략한다", async () => {
    // Given
    const { cache, pushTokenRepository, reader } = createFixture([
      { userId: "user-without-token", token: "ExponentPushToken[db-only]" },
    ]);
    await cache.set(PushTokenCacheKey.pushTokens("user-with-token"), [
      expoToken("ExponentPushToken[cached]"),
    ]);
    await cache.set(PushTokenCacheKey.pushTokens("user-without-token"), []);
    const findActive = vi.spyOn(pushTokenRepository, "listActivePushTokensByUsers");
    const setCache = vi.spyOn(cache, "set");

    // When
    const result = await reader.listByUserIds([
      UserId.reconstitute("user-with-token"),
      UserId.reconstitute("user-without-token"),
    ]);

    // Then
    expect([...result]).toEqual([["user-with-token", [expoToken("ExponentPushToken[cached]")]]]);
    expect(findActive).not.toHaveBeenCalled();
    expect(setCache).not.toHaveBeenCalled();
  });

  it("토큰 문자열만 담은 이전 캐시 값은 미스로 보고 저장소에서 채널·앱 버전과 함께 다시 읽는다", async () => {
    // Given
    const userId = "user-legacy-cache";
    const { cache, reader } = createFixture([
      { userId, token: "ExponentPushToken[db]", appVersion: "1.15.1" },
    ]);
    await cache.set(PushTokenCacheKey.pushTokens(userId), ["ExponentPushToken[db]"]);

    // When
    const result = await reader.listByUserId(UserId.reconstitute(userId));

    // Then
    expect(result).toEqual([expoToken("ExponentPushToken[db]", "1.15.1")]);
  });

  it("플랫폼 없이 저장한 이전 캐시 값은 미스로 보고 저장소에서 기기 플랫폼과 함께 다시 읽는다", async () => {
    // Given
    const userId = "user-cache-without-platform";
    const { cache, reader } = createFixture([
      {
        userId,
        deviceId: "android_device",
        token: "ExponentPushToken[android]",
        platform: "ANDROID",
      },
    ]);
    await cache.set(PushTokenCacheKey.pushTokens(userId), [
      { token: "ExponentPushToken[android]", channel: "EXPO", appVersion: null },
    ]);

    // When
    const result = await reader.listByUserIds([UserId.reconstitute(userId)]);

    // Then
    expect([...result]).toEqual([
      [userId, [expoToken("ExponentPushToken[android]", null, "ANDROID")]],
    ]);
  });

  it("이 서버가 모르는 채널의 토큰은 발송 대상에서 뺀다", async () => {
    // Given
    const userId = "user-unknown-channel";
    const { reader } = createFixture([
      { userId, deviceId: "ios_device-expo", token: "ExponentPushToken[expo]" },
      { userId, deviceId: "web_device", token: "web-push-endpoint", provider: "WEB_PUSH" },
    ]);

    // When
    const result = await reader.listByUserIds([UserId.reconstitute(userId)]);

    // Then
    expect([...result]).toEqual([[userId, [expoToken("ExponentPushToken[expo]")]]]);
  });

  it("빈 배치 입력은 캐시와 저장소를 조회하지 않는다", async () => {
    // Given
    const { cache, pushTokenRepository, reader } = createFixture();
    const mget = vi.spyOn(cache, "mget");
    const findActive = vi.spyOn(pushTokenRepository, "listActivePushTokensByUsers");

    // When
    const result = await reader.listByUserIds([]);

    // Then
    expect(result.size).toBe(0);
    expect(mget).not.toHaveBeenCalled();
    expect(findActive).not.toHaveBeenCalled();
  });
});
