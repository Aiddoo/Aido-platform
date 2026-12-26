import { createTodoDayAgendaFixture } from "#test/fixtures/notification/reminder-recipient.fixture";

import {
  decideEveningReminder,
  decideMorningReminder,
  type EveningReminderBriefing,
  type MorningReminderBriefing,
  type TodoDayAgenda,
} from "./daily-reminder.domain-service.js";
import type { RecipientActivityStatus } from "./recipient-activity.domain-service.js";

const ACTIVE: RecipientActivityStatus = { state: "active", daysSinceLastUse: 1 };
const FADING: RecipientActivityStatus = { state: "fading", daysSinceLastUse: 5 };
const RESTING: RecipientActivityStatus = { state: "resting", daysSinceLastUse: 8 };
const EMPTY = createTodoDayAgendaFixture();
const WALK = { title: "한강 산책", localTime: "15:00" };

function openDay(openCount: number, overrides: Partial<TodoDayAgenda> = {}): TodoDayAgenda {
  return createTodoDayAgendaFixture({
    totalCount: openCount,
    openCount,
    firstOpenTitle: WALK.title,
    ...overrides,
  });
}

interface MorningCase {
  readonly name: string;
  readonly status?: RecipientActivityStatus;
  readonly today?: TodoDayAgenda;
  readonly leftoverCount?: number;
  readonly expected: MorningReminderBriefing | null;
}

describe("decideMorningReminder — 아침 갈래", () => {
  it.each<MorningCase>([
    {
      name: "쉬는 첫날은 할 일이 있어도 쉼 안내",
      status: RESTING,
      today: openDay(2),
      expected: { kind: "pausing" },
    },
    {
      name: "쉬는 둘째 날부터는 보내지 않음",
      status: { state: "resting", daysSinceLastUse: 9 },
      today: openDay(2),
      expected: null,
    },
    {
      name: "시각 있는 일이 있으면 첫 일정",
      today: openDay(3, { nextTimed: WALK }),
      expected: { kind: "timed", count: 3, todo: WALK },
    },
    {
      name: "시각 있는 일이 없으면 개수와 첫 할 일",
      today: openDay(3),
      expected: { kind: "untimed", count: 3, todoTitle: WALK.title },
    },
    {
      name: "하나뿐이면 그 할 일",
      today: openDay(1, { nextTimed: WALK }),
      expected: { kind: "single", todoTitle: WALK.title, localTime: WALK.localTime },
    },
    {
      name: "하나뿐인데 이름이 공백이면 개수만",
      today: openDay(1, { firstOpenTitle: " " }),
      expected: { kind: "untimed", count: 1, todoTitle: null },
    },
    {
      name: "뜸해져도 할 일이 있으면 보냄",
      status: FADING,
      today: openDay(3),
      expected: { kind: "untimed", count: 3, todoTitle: WALK.title },
    },
    {
      name: "아침 전에 다 끝냈으면 보내지 않음",
      today: createTodoDayAgendaFixture({ totalCount: 2 }),
      leftoverCount: 1,
      expected: null,
    },
    {
      name: "빈 아침에 어제 남은 일이 있으면 그 수",
      leftoverCount: 2,
      expected: { kind: "leftover", count: 2 },
    },
    { name: "쓰는 중 1일째 빈 아침", expected: { kind: "empty" } },
    {
      name: "쓰는 중 2일째 빈 아침은 보내지 않음",
      status: { state: "active", daysSinceLastUse: 2 },
      expected: null,
    },
    {
      name: "쓰는 중 3일째 빈 아침",
      status: { state: "active", daysSinceLastUse: 3 },
      expected: { kind: "empty" },
    },
    {
      name: "처음 일주일의 빈 아침은 보내지 않음",
      status: { state: "new", daysSinceLastUse: 1 },
      leftoverCount: 2,
      expected: null,
    },
    { name: "뜸해진 사람의 빈 아침은 보내지 않음", status: FADING, expected: null },
  ])("$name", ({ status = ACTIVE, today = EMPTY, leftoverCount = 0, expected }) => {
    // When
    const briefing = decideMorningReminder({ status, today, leftoverCount });

    // Then
    expect(briefing).toEqual(expected);
  });
});

interface EveningCase {
  readonly name: string;
  readonly status?: RecipientActivityStatus;
  readonly today: TodoDayAgenda;
  readonly tomorrow?: TodoDayAgenda;
  readonly streak?: number;
  readonly isStreakAtRisk?: boolean;
  readonly expected: EveningReminderBriefing | null;
}

describe("decideEveningReminder — 저녁 갈래", () => {
  const done = createTodoDayAgendaFixture({ totalCount: 2 });
  const partial = openDay(2, { totalCount: 3 });

  it.each<EveningCase>([
    { name: "쉬는 중이면 보내지 않음", status: RESTING, today: done, expected: null },
    { name: "오늘 할 일이 없었으면 보내지 않음", today: EMPTY, expected: null },
    {
      name: "7일 연속은 내일 일정보다 먼저",
      today: done,
      tomorrow: openDay(1, { nextTimed: WALK }),
      streak: 7,
      expected: { kind: "streakWeek" },
    },
    { name: "14일 연속", today: done, streak: 14, expected: { kind: "streakTwoWeeks" } },
    { name: "30일마다", today: done, streak: 60, expected: { kind: "streakMonth", streak: 60 } },
    {
      name: "내일 시각 있는 일정",
      today: done,
      tomorrow: openDay(2, { nextTimed: WALK }),
      streak: 3,
      expected: { kind: "tomorrowTimed", todo: WALK },
    },
    {
      name: "내일 할 일이 있는 연속 2일",
      today: done,
      tomorrow: openDay(2),
      streak: 2,
      expected: { kind: "streak", streak: 2 },
    },
    {
      name: "연속이 아니면 내일 할 일 수",
      today: done,
      tomorrow: openDay(2),
      streak: 1,
      expected: { kind: "tomorrowTodos", count: 2 },
    },
    {
      name: "내일이 비면 이어지지 않을 연속 기록을 말하지 않음",
      today: done,
      streak: 5,
      expected: { kind: "tomorrowEmpty", completedCount: 2 },
    },
    {
      name: "끊길 위기인데 일부 끝냄",
      today: partial,
      streak: 5,
      isStreakAtRisk: true,
      expected: { kind: "streakAtRiskPartial", streak: 5, remaining: 2 },
    },
    {
      name: "끊길 위기인데 하나도 안 끝냄",
      today: openDay(2),
      streak: 5,
      isStreakAtRisk: true,
      expected: { kind: "streakAtRiskNone", streak: 5 },
    },
    {
      name: "하나 남음",
      today: openDay(1, { totalCount: 3 }),
      expected: { kind: "oneLeft", todoTitle: WALK.title },
    },
    {
      name: "일부 끝냄",
      today: partial,
      expected: { kind: "partial", completedCount: 1, remaining: 2 },
    },
    { name: "하나도 안 끝냄", today: openDay(2), expected: { kind: "none", remaining: 2 } },
  ])(
    "$name",
    ({
      status = ACTIVE,
      today,
      tomorrow = EMPTY,
      streak = 0,
      isStreakAtRisk = false,
      expected,
    }) => {
      // When
      const briefing = decideEveningReminder({ status, today, tomorrow, streak, isStreakAtRisk });

      // Then
      expect(briefing).toEqual(expected);
    },
  );
});
