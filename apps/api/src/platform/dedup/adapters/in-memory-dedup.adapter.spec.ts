import { describeDedupProviderContract } from "#test/contracts/platform/dedup-provider.contract";

import { DEDUP_MAX_MEMBERS, InMemoryDedupAdapter } from "./in-memory-dedup.adapter.js";

describeDedupProviderContract({
  name: "InMemoryDedupAdapter",
  createProvider: () => new InMemoryDedupAdapter(),
});

describe("InMemoryDedupAdapter — 크기 상한", () => {
  it("같은 집합에 추가된 수신자까지 세어 전체 한도를 넘으면 오래된 집합을 버린다", async () => {
    // Given
    const dedup = new InMemoryDedupAdapter();
    const members = Array.from({ length: DEDUP_MAX_MEMBERS - 1 }, (_, index) => String(index));
    await dedup.addMembers("yesterday", ["first"], 60_000);
    await dedup.addMembers("today", members, 60_000);

    // When
    await dedup.addMembers("today", ["new"], 60_000);

    // Then
    expect(await dedup.filterMembers("yesterday", ["first"])).toEqual(new Set());
    expect(await dedup.filterMembers("today", ["0", "new"])).toEqual(new Set(["0", "new"]));
    dedup.onApplicationShutdown();
  });

  it("집합이 계속 늘어도 수신자 합계가 한도를 넘으면 가장 오래된 집합부터 버린다", async () => {
    // Given
    const dedup = new InMemoryDedupAdapter();
    const batchSize = 1000;
    const members = Array.from({ length: batchSize }, (_, index) => String(index));
    for (let index = 0; index < DEDUP_MAX_MEMBERS / batchSize; index++) {
      await dedup.addMembers(`batch-${index}`, members, 60_000);
    }

    // When
    await dedup.addMembers("last", ["new"], 60_000);

    // Then
    expect(await dedup.filterMembers("batch-0", ["0"])).toEqual(new Set());
    expect(await dedup.filterMembers("batch-1", ["0"])).toEqual(new Set(["0"]));
    expect(await dedup.filterMembers("last", ["new"])).toEqual(new Set(["new"]));
  });

  it("종료 뒤 늦게 끝난 작업은 수신자나 만료 타이머를 남기지 않는다", async () => {
    // Given
    vi.useFakeTimers();
    const dedup = new InMemoryDedupAdapter();
    try {
      await dedup.addMembers("last", ["new"], 60_000);

      // When
      dedup.onApplicationShutdown();
      await dedup.addMembers("last", ["late"], 60_000);

      // Then
      expect(await dedup.filterMembers("last", ["new", "late"])).toEqual(new Set());
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
