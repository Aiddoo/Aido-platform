import { INVITE_FIXTURE_NOW } from "#test/fixtures/social/invite.fixture";
import { createRewardGrantFixture } from "#test/fixtures/social/reward-grant.fixture";

import { INVITE_REWARD_MAX_ATTEMPTS } from "./invite-redemptions.constants.js";

const NOW = INVITE_FIXTURE_NOW.add({ hours: 1 });

describe("RewardGrant", () => {
  it.each(["PENDING", "FAILED"] as const)("%s 지급은 한 번만 적용한다", (status) => {
    // Given
    const grant = createRewardGrantFixture({ status });

    // When
    const applied = [grant.markApplied(NOW), grant.markApplied(NOW.add({ hours: 1 }))];

    // Then
    expect(applied).toEqual([true, false]);
    expect(grant.toPrimitives()).toMatchObject({
      status: "APPLIED",
      appliedAt: NOW,
      updatedAt: NOW,
    });
  });

  it("실패는 첫 실행만 시도로 세고 마지막 오류를 남긴다", () => {
    // Given
    const grant = createRewardGrantFixture();

    // When
    const recorded = [
      grant.recordFailure({ errorCode: "USER_0601", countsAttempt: true, now: NOW }),
      grant.recordFailure({ errorCode: "APPLY_FAILED", countsAttempt: false, now: NOW }),
    ];

    // Then
    expect(recorded).toEqual([true, true]);
    expect(grant.toPrimitives()).toMatchObject({
      status: "FAILED",
      attempts: 1,
      lastErrorCode: "APPLY_FAILED",
    });
  });

  it("잠금을 기다리는 동안 재시도를 다 쓰면 적용과 추가 실패 기록을 모두 막는다", () => {
    // Given
    const grant = createRewardGrantFixture({
      status: "FAILED",
      attempts: INVITE_REWARD_MAX_ATTEMPTS,
      lastErrorCode: "APPLY_FAILED",
    });
    const before = grant.toPrimitives();

    // When
    const applied = grant.markApplied(NOW);
    const recorded = grant.recordFailure({
      errorCode: "APPLY_FAILED",
      countsAttempt: true,
      now: NOW,
    });

    // Then
    expect([applied, recorded]).toEqual([false, false]);
    expect(grant.toPrimitives()).toEqual(before);
  });

  it("이미 적용한 지급은 늦은 실패로 되돌리지 않는다", () => {
    // Given
    const grant = createRewardGrantFixture({ status: "APPLIED", appliedAt: NOW });
    const before = grant.toPrimitives();

    // When
    const recorded = grant.recordFailure({
      errorCode: "APPLY_FAILED",
      countsAttempt: true,
      now: NOW.add({ hours: 1 }),
    });

    // Then
    expect(recorded).toBe(false);
    expect(grant.toPrimitives()).toEqual(before);
  });
});
