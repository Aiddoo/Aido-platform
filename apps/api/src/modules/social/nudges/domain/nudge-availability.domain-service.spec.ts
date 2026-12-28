import { resolveNudgeAvailability } from "./nudge-availability.domain-service.js";
import type { NudgeableTodo } from "./nudge-eligibility.domain-service.js";

const TODAY = Temporal.PlainDate.from("2026-07-26");
const LAST_SENT_AT = Temporal.Instant.from("2026-07-25T00:30:00Z");
const AVAILABLE_AT = Temporal.Instant.from("2026-07-26T00:30:00Z");

function todo(overrides: Partial<NudgeableTodo> = {}): NudgeableTodo {
  return { completed: false, startDate: TODAY, endDate: null, ...overrides };
}

describe("resolveNudgeAvailability — 할 일 줄의 콕 상태", () => {
  it("보낸 적이 없으면 보낼 수 있다", () => {
    // When
    const availability = resolveNudgeAvailability({
      todo: todo(),
      today: TODAY,
      lastSentAt: null,
      now: AVAILABLE_AT,
    });

    // Then
    expect(availability).toEqual({ state: "AVAILABLE", availableAt: null });
  });

  it.each([
    {
      name: "다시 보낼 수 있는 시각 1초 전",
      now: AVAILABLE_AT.subtract({ seconds: 1 }),
      expected: { state: "SENT", availableAt: AVAILABLE_AT },
    },
    {
      name: "다시 보낼 수 있는 바로 그 시각",
      now: AVAILABLE_AT,
      expected: { state: "AVAILABLE", availableAt: null },
    },
    {
      name: "다시 보낼 수 있는 시각 1초 뒤",
      now: AVAILABLE_AT.add({ seconds: 1 }),
      expected: { state: "AVAILABLE", availableAt: null },
    },
  ])("[$name]에는 [$expected.state]다", ({ now, expected }) => {
    // When
    const availability = resolveNudgeAvailability({
      todo: todo(),
      today: TODAY,
      lastSentAt: LAST_SENT_AT,
      now,
    });

    // Then
    expect(availability).toEqual(expected);
  });

  it.each([
    { name: "끝낸 오늘 할 일", target: todo({ completed: true }) },
    { name: "내일 할 일", target: todo({ startDate: TODAY.add({ days: 1 }) }) },
    {
      name: "어제 끝난 기간 할 일",
      target: todo({
        startDate: TODAY.subtract({ days: 3 }),
        endDate: TODAY.subtract({ days: 1 }),
      }),
    },
  ])("[$name]은 방금 콕을 보냈어도 보낼 대상이 아니다", ({ target }) => {
    // When
    const availability = resolveNudgeAvailability({
      todo: target,
      today: TODAY,
      lastSentAt: LAST_SENT_AT,
      now: LAST_SENT_AT.add({ minutes: 1 }),
    });

    // Then
    expect(availability).toEqual({ state: "UNAVAILABLE", availableAt: null });
  });
});
