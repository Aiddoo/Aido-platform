import { USAGE_SUBJECT_ALL } from "#api/platform/metering/usage-meter.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createAiTestConfig } from "#test/doubles/ai-assistance/stub-ai-provider-http";
import { StubAiSpendMeter } from "#test/doubles/ai-assistance/stub-ai-spend-meter";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { suppressLogger } from "#test/setup/suppress-logger";

import { AiSpendBudgetAdapter } from "./ai-spend-budget.adapter.js";

const USER_ID = UserId.reconstitute("user-1");

function setup() {
  const meter = new StubAiSpendMeter();
  const budget = new AiSpendBudgetAdapter(
    createAiTestConfig(),
    meter,
    new RecordingOperationalAlert(),
    new FixedClock(Temporal.Instant.from("2026-11-05T03:00:00Z")),
  );
  return { meter, budget };
}

describe("AiSpendBudgetAdapter — 비용 조회 실패", () => {
  beforeEach(suppressLogger);

  it.each([
    {
      taskClass: "interactive",
      periodKey: "2026-11-05",
      amount: 3_000_000,
      reason: "daily-budget",
    },
    {
      taskClass: "interactive",
      periodKey: "2026-11",
      amount: 30_000_000,
      reason: "monthly-budget",
    },
    {
      taskClass: "background",
      periodKey: "2026-11-05",
      amount: 2_000_000,
      reason: "daily-budget",
    },
  ] as const)(
    "사용자 비용 조회에 실패해도 $taskClass 요청은 전역 $reason 상한에서 중단한다",
    async ({ taskClass, periodKey, amount, reason }) => {
      // Given
      const { meter, budget } = setup();
      const key = { meter: "ai.spend", periodKey, subject: USAGE_SUBJECT_ALL };
      await meter.add([{ key, amount }]);
      meter.failNextReadFor = USER_ID.value;

      // When
      const decision = await budget.decide({ taskClass, userId: USER_ID });

      // Then
      expect(decision).toEqual({ type: "halted", reason });
    },
  );

  it.each([
    { scope: "전역", subject: USAGE_SUBJECT_ALL },
    { scope: "사용자", subject: USER_ID.value },
  ])(
    "[$scope] 비용 조회에 실패한 요청은 허용하고 다음 요청에는 사용자 상한을 적용한다",
    async ({ subject }) => {
      // Given
      const { meter, budget } = setup();
      const key = { meter: "ai.spend", periodKey: "2026-11-05", subject: USER_ID.value };
      await meter.add([{ key, amount: 250_000 }]);
      meter.failNextReadFor = subject;

      // When
      const unavailable = await budget.decide({ taskClass: "interactive", userId: USER_ID });
      const recovered = await budget.decide({ taskClass: "interactive", userId: USER_ID });

      // Then
      expect(unavailable).toEqual({ type: "allowed" });
      expect(recovered).toEqual({ type: "user-limited" });
    },
  );
});
