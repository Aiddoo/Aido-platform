import { PLAN_CATALOG } from "@aido/api/vocabulary";

import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { RecordingAfterCommitRegistry } from "#test/doubles/platform/recording-after-commit-registry";
import { ACCESS_FIXTURE_NOW } from "#test/fixtures/access/access-user.fixture";
import { createEntitlementFixture } from "#test/fixtures/access/entitlement.fixture";

import { GrantFeatureUseCase } from "./grant-feature.use-case.js";

describe("GrantFeatureUseCase", () => {
  it("초대 보상은 커밋 뒤에만 캐시된 친구 한도에 반영하고 같은 보상은 한 번만 더한다", async () => {
    // Given
    const clock = new FixedClock(ACCESS_FIXTURE_NOW);
    const { userId, reader, accessStateReader, cache } = createEntitlementFixture({}, { clock });
    const afterCommit = new RecordingAfterCommitRegistry();
    const grant = new GrantFeatureUseCase({
      featureGrantRepository: accessStateReader.featureGrants,
      entitlementCache: cache,
      afterCommit,
      clock,
    });
    const reward = { userId, feature: "FRIEND", quantity: 2, sourceKey: "invite:1" } as const;
    const before = await reader.findFeatureLimit(userId, "FRIEND");

    // When
    const first = await grant.execute(reward);
    const pending = await reader.findFeatureLimit(userId, "FRIEND");
    const latest = await reader.findFeatureLimitInTransaction(userId, "FRIEND");
    await afterCommit.runAll();
    const duplicate = await grant.execute(reward);
    const committed = await reader.findFeatureLimit(userId, "FRIEND");

    // Then
    expect(first).toEqual({ status: "granted" });
    expect(duplicate).toEqual({ status: "duplicate" });
    const limit = PLAN_CATALOG.FRIEND.free;
    expect([before, pending, latest, committed]).toEqual([limit, limit, limit + 2, limit + 2]);
  });
});
