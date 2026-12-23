import { Reminder } from "./reminder.aggregate.js";

const SCHEDULED_MS = Temporal.Instant.from("2027-01-01T00:10:00Z").epochMilliseconds;

describe("Reminder", () => {
  it("예약할 때 붙인 단계 이름으로 발송할 때도 같은 울릴 시각을 얻는다", () => {
    // Given
    const planned = Reminder.create(SCHEDULED_MS, 30);

    // When
    const restored = Reminder.reconstitute(SCHEDULED_MS, planned.stageLabel);

    // Then
    expect(planned.fireAtMs).toBe(Temporal.Instant.from("2026-12-31T23:40:00Z").epochMilliseconds);
    expect(restored?.fireAtMs).toBe(planned.fireAtMs);
  });

  it.each(["snooze", "series-paused", "0min", "30", "9999min"])(
    "사전 알림 단계가 아닌 %s는 복원하지 않는다",
    (stageLabel) => {
      // When
      const restored = Reminder.reconstitute(SCHEDULED_MS, stageLabel);

      // Then
      expect(restored).toBeNull();
    },
  );

  it.each([
    { label: "고르지 않아 기본값(10분·60분)", selected: null, expected: [true, false] },
    { label: "30분만 고름", selected: [30], expected: [false, true] },
    { label: "알림을 모두 끔", selected: [], expected: [false, false] },
  ])("$label: 고른 단계만 보낸다", ({ selected, expected }) => {
    // Given
    const reminders = [10, 30].map((minutes) => Reminder.create(SCHEDULED_MS, minutes));

    // When
    const isSelected = reminders.map((reminder) => reminder.isSelected(selected));

    // Then
    expect(isSelected).toEqual(expected);
  });
});
