import { resolveReminderNudgeAvailability } from "./reminder-nudge-availability.domain-service.js";

const LAST_SENT_AT = Temporal.Instant.from("2026-07-26T00:30:00Z");
const AVAILABLE_AT = Temporal.Instant.from("2026-07-26T01:30:00Z");

describe("resolveReminderNudgeAvailability — 친구 줄의 리마인드 콕 상태", () => {
  it("오늘 할 일이 없는 친구에게 보낸 적이 없으면 보낼 수 있다", () => {
    // When
    const availability = resolveReminderNudgeAvailability({
      isFriend: true,
      todayTodoCount: 0,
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
    const availability = resolveReminderNudgeAvailability({
      isFriend: true,
      todayTodoCount: 0,
      lastSentAt: LAST_SENT_AT,
      now,
    });

    // Then
    expect(availability).toEqual(expected);
  });

  it.each([
    { name: "오늘 할 일이 하나 있는 친구", isFriend: true, todayTodoCount: 1 },
    { name: "친구가 아닌 사람", isFriend: false, todayTodoCount: 0 },
  ])("[$name]는 방금 콕을 보냈어도 보낼 대상이 아니다", ({ isFriend, todayTodoCount }) => {
    // When
    const availability = resolveReminderNudgeAvailability({
      isFriend,
      todayTodoCount,
      lastSentAt: LAST_SENT_AT,
      now: LAST_SENT_AT.add({ minutes: 1 }),
    });

    // Then
    expect(availability).toEqual({ state: "UNAVAILABLE", availableAt: null });
  });
});
