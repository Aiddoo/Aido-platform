import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { CachedSession } from "../../application/ports/session-cache.port.js";
import { SessionId } from "../../domain/session-id.vo.js";
import { SessionCacheKey } from "../cache/session-cache.keyspace.js";
import { SessionCacheAdapter } from "./session-cache.adapter.js";

const SESSION_ID = SessionId.reconstitute("session-1");
const VALID_SESSION: CachedSession = {
  userId: UserId.reconstitute("user-1"),
  expiresAt: "2026-11-20T00:00:00.000Z",
  revokedAt: null,
  userStatus: "ACTIVE",
  userDeletedAt: null,
};
const ROTATED_SESSION: CachedSession = { ...VALID_SESSION, expiresAt: "2026-11-27T00:00:00.000Z" };

function setUp() {
  const store = new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 100 });
  return { store, cache: new SessionCacheAdapter(store) };
}

describe("SessionCacheAdapter — 폐기·회전과 늦은 저장", () => {
  it.each([
    ["잘못된 만료 시각", { expiresAt: "not-a-date" }],
    ["없는 계정 상태", { userStatus: undefined }],
    ["알 수 없는 계정 상태", { userStatus: "OTHER" }],
  ])("캐시의 %s 때문에 세션을 저장소에서 다시 읽는다", async (_reason, fields) => {
    // Given
    const { store, cache } = setUp();
    await store.set(SessionCacheKey.session(SESSION_ID.value), {
      ...VALID_SESSION,
      userId: VALID_SESSION.userId.value,
      ...fields,
    });

    // When
    const session = await cache.wrapSession(SESSION_ID, async () => ROTATED_SESSION);

    // Then
    expect(session).toEqual(ROTATED_SESSION);
  });

  it("DB를 읽는 사이 폐기되면 읽은 '살아 있음' 값을 저장하지 않는다", async () => {
    // Given
    const { store, cache } = setUp();
    const readBeforeRevoke = async () => {
      await cache.invalidateSessions([SESSION_ID]);
      return VALID_SESSION;
    };

    // When
    const lateRead = await cache.wrapSession(SESSION_ID, readBeforeRevoke);
    const storedAfterRevoke = await store.has(SessionCacheKey.session(SESSION_ID.value));

    // Then
    expect(lateRead).toEqual(VALID_SESSION);
    expect(storedAfterRevoke).toBe(false);
  });

  it("폐기 목록에 든 세션만 지우고 빈 목록과 중복은 허용한다", async () => {
    // Given
    const { cache } = setUp();
    const second = SessionId.reconstitute("session-2");
    const retained = SessionId.reconstitute("session-3");
    const sessions = [SESSION_ID, second, retained];
    for (const session of sessions) {
      await cache.wrapSession(session, async () => VALID_SESSION);
    }

    // When
    await cache.invalidateSessions([]);
    await cache.invalidateSessions([SESSION_ID, second, second]);
    const results = await Promise.all(
      sessions.map((session) => cache.wrapSession(session, async () => ROTATED_SESSION)),
    );

    // Then
    expect(results).toEqual([ROTATED_SESSION, ROTATED_SESSION, VALID_SESSION]);
  });

  it("회전으로 지운 세션은 세대를 바꾸지 않아 다음 확인이 새 만료 시각을 다시 캐시한다", async () => {
    // Given
    const { cache } = setUp();
    await cache.wrapSession(SESSION_ID, async () => VALID_SESSION);

    // When
    await cache.evictSession(SESSION_ID);
    const refreshed = await cache.wrapSession(SESSION_ID, async () => ROTATED_SESSION);
    const cached = await cache.wrapSession(SESSION_ID, async () => VALID_SESSION);

    // Then
    expect(refreshed).toEqual(ROTATED_SESSION);
    expect(cached).toEqual(ROTATED_SESSION);
  });
});
