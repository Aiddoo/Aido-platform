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
    dedup.onModuleDestroy();
  });
});
