import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { NoCacheStore } from "#test/doubles/platform/no-cache-store";

import { TodoSeriesCatchUpThrottleAdapter } from "./todo-series-catch-up-throttle.adapter.js";

const NOW = Temporal.Instant.from("2026-11-05T23:00:00Z");
const NEXT_UTC_DAY = Temporal.Instant.from("2026-11-06T00:00:00Z");
const CHECK = {
  userId: UserId.reconstitute("user-1"),
  date: Temporal.PlainDate.from("2026-11-05"),
};

function setup() {
  const clock = new FixedClock(NOW);
  const cache = new InMemoryCacheStore({
    defaultTtlMs: 60_000,
    maxItems: 100,
    nowMs: () => clock.now().epochMilliseconds,
  });
  return { clock, cache, throttle: new TodoSeriesCatchUpThrottleAdapter(cache, clock) };
}

describe("반복 할 일 확인 기록 — 공용 캐시", () => {
  it("같은 캐시를 쓰는 다른 서버도 다음 확인 시각을 읽고 다른 날짜의 기록은 읽지 않는다", async () => {
    // Given
    const { cache, clock, throttle } = setup();
    const otherServer = new TodoSeriesCatchUpThrottleAdapter(cache, clock);
    await throttle.storeNextCheckAt(CHECK, NEXT_UTC_DAY);

    // When
    const sameDay = await otherServer.findNextCheckAt(CHECK);
    const nextDay = await otherServer.findNextCheckAt({
      ...CHECK,
      date: CHECK.date.add({ days: 1 }),
    });

    // Then
    expect(sameDay?.toString()).toBe("2026-11-06T00:00:00Z");
    expect(nextDay).toBeNull();
  });

  it("다음 확인 시각이 되면 기록이 사라진다", async () => {
    // Given
    const { clock, throttle } = setup();
    await throttle.storeNextCheckAt(CHECK, NEXT_UTC_DAY);

    // When
    clock.advanceBy({ minutes: 59, seconds: 59 });
    const justBefore = await throttle.findNextCheckAt(CHECK);
    clock.advanceBy({ seconds: 1, milliseconds: 1 });
    const after = await throttle.findNextCheckAt(CHECK);

    // Then
    expect(justBefore).not.toBeNull();
    expect(after).toBeNull();
  });

  it("저장하지 못하는 캐시에서는 기록이 없다고 답한다", async () => {
    // Given
    const cache = new NoCacheStore();
    const throttle = new TodoSeriesCatchUpThrottleAdapter(cache, new FixedClock(NOW));

    // When
    await throttle.storeNextCheckAt(CHECK, NEXT_UTC_DAY);
    const nextCheckAt = await throttle.findNextCheckAt(CHECK);

    // Then
    expect(nextCheckAt).toBeNull();
    expect(cache.stored).toEqual([
      { key: "aido:v1:todo-series:catch-up:user-1:2026-11-05", ttlMs: 3_600_000 },
    ]);
  });
});
