import { InMemoryTodoOccurrenceWriter } from "#test/doubles/planning/in-memory-todo-occurrence-writer";
import { RecordingMutationLock } from "#test/doubles/platform/recording-mutation-lock";
import { createPlanningTodoRecordFixture } from "#test/fixtures/planning/todo-response.fixture";
import { createTodoSeriesFixture } from "#test/fixtures/planning/todo-series.fixture";

import { RemapFollowingOccurrencesUseCase } from "./remap-following-occurrences.use-case.js";

const TUESDAY = Temporal.PlainDate.from("2026-11-10");

describe("RemapFollowingOccurrencesUseCase", () => {
  it.each([
    { name: "따로 고른 시각", reminderMinutes: [30] },
    { name: "따로 끈 알림", reminderMinutes: [] },
    { name: "기본값으로 되돌린 알림", reminderMinutes: null },
  ])(
    "기준 회차를 새 날짜로 옮기면 규칙이 아니라 그 회차의 알림으로 예약한다: $name",
    async ({ reminderMinutes }) => {
      // Given
      const series = createTodoSeriesFixture({
        scheduledLocalTime: "09:00",
        reminderMinutes: [10],
        startDate: TUESDAY,
        rule: {
          frequency: "WEEKLY",
          interval: 1,
          weekdays: ["MON"],
          monthDay: null,
          end: { type: "NEVER" },
        },
      });
      const pivotRow = createPlanningTodoRecordFixture({
        id: 1,
        userId: series.userId.value,
        seriesId: series.id.value,
        startDate: TUESDAY,
        occurrenceDate: TUESDAY,
        reminderMinutes,
      });
      const occurrenceWriter = new InMemoryTodoOccurrenceWriter(new Map([[pivotRow.id, pivotRow]]));
      const useCase = new RemapFollowingOccurrencesUseCase({
        occurrenceWriter,
        mutationLock: new RecordingMutationLock(),
      });

      // When
      const { reminders } = await useCase.execute({
        pivotTodoId: pivotRow.id,
        source: series,
        following: [],
        target: series,
        pivot: TUESDAY,
        now: Temporal.Instant.from("2026-11-10T00:00:00Z"),
      });

      // Then
      expect(reminders).toEqual([
        expect.objectContaining({
          scheduledTime: Temporal.Instant.from("2026-11-16T00:00:00Z"),
          reminderMinutes,
        }),
      ]);
    },
  );
});
