import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { suppressLogger } from "#test/setup/suppress-logger";

import { PremiumGrantSweepProcessor } from "./premium-grant-sweep.processor.js";

const NOW = Temporal.Instant.from("2027-01-04T12:00:00.000Z");
const NOTICE_RESULT = { notifiedCount: 0, deferredCount: 0, skippedCount: 0, hasRemaining: false };
const SWEEP_RESULT = {
  userCount: 0,
  changedGrantCount: 0,
  failedUserCount: 0,
  hasRemaining: false,
  lapsedUserCount: 0,
  lapsedFailedUserCount: 0,
  hasRemainingLapsed: false,
};

function createProcessor(failing: { readonly step: string; readonly error: Error } | null) {
  const ran: string[] = [];
  const nows: Temporal.Instant[] = [];
  const run = async (step: string, now: Temporal.Instant) => {
    ran.push(step);
    nows.push(now);
    if (failing?.step === step) {
      throw failing.error;
    }
  };

  const noticeStep = (step: string) => ({
    execute: async ({ now }: { readonly now: Temporal.Instant }) => {
      await run(step, now);
      return NOTICE_RESULT;
    },
  });

  const processor = new PremiumGrantSweepProcessor(
    {
      execute: async ({ now }) => {
        await run("sweep", now);
        return SWEEP_RESULT;
      },
    },
    noticeStep("premium-grant-ending"),
    noticeStep("trial-ending"),
    noticeStep("renewal-upcoming"),
    new InMemoryJobQueue(),
    new FixedClock(NOW),
  );
  return { processor, ran, nows };
}

describe("PremiumGrantSweepProcessor — 보상 정리와 결제 안내 주기", () => {
  beforeEach(suppressLogger);

  it("정리를 먼저 하고 안내 단계를 같은 시계의 지금으로 차례로 돌린다", async () => {
    // Given
    const { processor, ran, nows } = createProcessor(null);

    // When
    await processor.process();

    // Then
    expect(ran).toEqual(["sweep", "premium-grant-ending", "trial-ending", "renewal-upcoming"]);
    expect(nows).toEqual([NOW, NOW, NOW, NOW]);
  });

  it("한 안내 단계가 실패해도 다음 안내를 보내고 잡은 실패로 끝내 재시도에 맡긴다", async () => {
    // Given
    const failure = new Error("trial notice failed");
    const { processor, ran } = createProcessor({ step: "trial-ending", error: failure });

    // When
    const processed = processor.process();

    // Then
    await expect(processed).rejects.toBe(failure);
    expect(ran).toEqual(["sweep", "premium-grant-ending", "trial-ending", "renewal-upcoming"]);
  });

  it("정리가 실패하면 안내 단계를 돌리지 않고 던진다", async () => {
    // Given
    const failure = new Error("sweep failed");
    const { processor, ran } = createProcessor({ step: "sweep", error: failure });

    // When
    const processed = processor.process();

    // Then
    await expect(processed).rejects.toBe(failure);
    expect(ran).toEqual(["sweep"]);
  });
});
