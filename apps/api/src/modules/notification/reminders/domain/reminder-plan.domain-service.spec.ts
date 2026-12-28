import { REMINDER_LATE_LIMIT_MINUTES } from "../../shared/domain/reminder-occurrence.domain-service.js";
import {
  isReminderStillPlanned,
  planReminderJobs,
  reminderLateSkipReason,
  REMINDER_STAGES,
} from "./reminder-plan.domain-service.js";
import { Reminder } from "./reminder.aggregate.js";

const NOW = 1_000_000_000;
const MINUTE_MS = 60_000;

describe("리마인더 예약 계획", () => {
  it.each([
    { name: "2시간 뒤", minutes: 120, labels: ["60min", "10min"] },
    { name: "60분 1초 뒤", minutes: 60 + 1 / 60, labels: ["60min", "10min"] },
    { name: "정확히 60분 뒤", minutes: 60, labels: ["10min"] },
    { name: "30분 뒤", minutes: 30, labels: ["10min"] },
    { name: "10분 1초 뒤", minutes: 10 + 1 / 60, labels: ["10min"] },
    { name: "정확히 10분 뒤", minutes: 10, labels: [] },
    { name: "5분 뒤", minutes: 5, labels: [] },
    { name: "지금", minutes: 0, labels: [] },
    { name: "1분 전", minutes: -1, labels: [] },
  ])("[$name]이면 앞으로 남은 단계만 예약한다", ({ minutes, labels }) => {
    // Given
    const scheduledMs = NOW + minutes * MINUTE_MS;
    // When
    const jobs = planReminderJobs(scheduledMs, NOW, null);
    // Then
    expect(jobs.map(({ label }) => label)).toEqual(labels);
    expect(jobs.every(({ delay }) => delay > 0)).toBe(true);
  });

  it("각 단계는 시각에서 리드 타임을 뺀 때 시작한다", () => {
    // Given
    const scheduledMs = NOW + 120 * MINUTE_MS;
    // When
    const jobs = planReminderJobs(scheduledMs, NOW, null);
    // Then
    expect(jobs.map(({ delay }) => delay)).toEqual(
      REMINDER_STAGES.map(({ leadTimeMs }) => 120 * MINUTE_MS - leadTimeMs),
    );
  });
});

describe("예약한 리마인더가 아직 유효한지", () => {
  // 60분 단계라 23:00에 울린다
  const SCHEDULED_AT = Temporal.Instant.from("2026-11-10T00:00:00Z");
  const FIRE_AT = SCHEDULED_AT.subtract({ minutes: 60 });

  it.each([
    { name: "울릴 시각이 되면", input: { now: FIRE_AT }, expected: true },
    {
      name: "울릴 시각 1ms 전이면",
      input: { now: FIRE_AT.subtract({ milliseconds: 1 }) },
      expected: false,
    },
    {
      name: "예약한 뒤 할 일 시각을 옮겼으면",
      input: { plannedAtMs: SCHEDULED_AT.epochMilliseconds - MINUTE_MS },
      expected: false,
    },
    {
      name: "예약 시각을 남기지 않던 옛 작업이면",
      input: { plannedAtMs: undefined },
      expected: true,
    },
    { name: "사용자가 그 단계를 뺐으면", input: { reminderMinutes: [10] }, expected: false },
    { name: "알림을 모두 껐으면", input: { reminderMinutes: [] }, expected: false },
    { name: "단계를 고르지 않아 기본값이면", input: { reminderMinutes: null }, expected: true },
  ])("$name [$expected]이다", ({ input, expected }) => {
    // Given
    const params = {
      reminder: Reminder.create(SCHEDULED_AT.epochMilliseconds, 60),
      reminderMinutes: [60, 10],
      scheduledAt: SCHEDULED_AT,
      plannedAtMs: SCHEDULED_AT.epochMilliseconds,
      now: FIRE_AT,
      ...input,
    };
    // When
    const isPlanned = isReminderStillPlanned(params);
    // Then
    expect(isPlanned).toBe(expected);
  });
});

describe("늦게 꺼낸 리마인더 단계", () => {
  // 할 일 시각. 60분 단계는 23:00, 10분 단계는 23:50에 울려야 했다
  const SCHEDULED_AT = Temporal.Instant.from("2026-11-10T00:00:00Z");

  it.each([
    {
      name: "10분 단계를 할 일 시각에 꺼내면",
      stageLabel: "10min",
      now: SCHEDULED_AT,
      reason: "todo-started",
    },
    {
      name: "10분 단계를 할 일 시각 1ms 전에 꺼내면",
      stageLabel: "10min",
      now: SCHEDULED_AT.subtract({ milliseconds: 1 }),
      reason: null,
    },
    {
      name: "10분 단계가 11분 늦으면",
      stageLabel: "10min",
      now: SCHEDULED_AT.add({ minutes: 1 }),
      reason: "todo-started",
    },
    {
      name: "60분 단계가 14분 늦으면",
      stageLabel: "60min",
      now: SCHEDULED_AT.subtract({ minutes: 46 }),
      reason: null,
    },
    {
      name: "60분 단계가 정확히 15분 늦으면",
      stageLabel: "60min",
      now: SCHEDULED_AT.subtract({ minutes: 45 }),
      reason: null,
    },
    {
      name: "60분 단계가 15분 1ms 늦으면",
      stageLabel: "60min",
      now: SCHEDULED_AT.subtract({ minutes: 45 }).add({ milliseconds: 1 }),
      reason: "late-over-15m",
    },
  ])("$name 건너뛰는 사유는 [$reason]이다", ({ stageLabel, now, reason }) => {
    // Given
    const params = {
      scheduledAt: SCHEDULED_AT,
      stageLabel,
      now,
      limitMinutes: REMINDER_LATE_LIMIT_MINUTES,
    };
    // When
    const skipReason = reminderLateSkipReason(params);
    // Then
    expect(skipReason).toBe(reason);
  });
});
