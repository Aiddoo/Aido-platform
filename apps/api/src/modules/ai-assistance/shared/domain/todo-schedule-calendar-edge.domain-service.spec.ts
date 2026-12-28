import {
  createScheduleDraftFixture,
  type ScheduleDraftInput,
} from "#test/fixtures/ai-assistance/ai-response.fixture";

import type { ScheduleDraft } from "./todo-draft.constants.js";
import { resolveTodoSchedule } from "./todo-schedule.domain-service.js";

const SEOUL = "Asia/Seoul";
const LOS_ANGELES = "America/Los_Angeles";

const none = { pattern: "NONE" } as const;
const draft = (overrides: ScheduleDraftInput = {}): ScheduleDraft =>
  createScheduleDraftFixture({ repeat: none, ...overrides });
const resolveAt = (iso: string, timezone: string, input: ScheduleDraft) =>
  resolveTodoSchedule(input, { now: new Date(iso), timezone });

const tomorrow = draft({ date: { kind: "OFFSET_DAYS", amount: 1 } });

describe("resolveTodoSchedule — 윤일", () => {
  // 서울 2028-02-28(월) 12:00
  const NOW = "2028-02-28T03:00:00Z";

  it.each([
    { name: "내일", amount: 1, expected: "2028-02-29" },
    { name: "모레", amount: 2, expected: "2028-03-01" },
    { name: "글피", amount: 3, expected: "2028-03-02" },
  ])("Given 윤년 2월 28일 When $name Then $expected 이다", ({ amount, expected }) => {
    // When
    const result = resolveAt(NOW, SEOUL, draft({ date: { kind: "OFFSET_DAYS", amount } }));

    // Then
    expect(result.startDate).toBe(expected);
  });

  it("Given 평년 2월 28일 When 내일 Then 3월 1일이다", () => {
    // When
    const result = resolveAt("2027-02-28T03:00:00Z", SEOUL, tomorrow);

    // Then
    expect(result.startDate).toBe("2027-03-01");
  });

  it.each([
    { name: "윤년", now: "2028-01-15T03:00:00Z", expected: "2028-02-29" },
    { name: "평년", now: "2027-01-15T03:00:00Z", expected: "2027-02-28" },
  ])("Given $name 1월 When 다음 달 말일 Then $expected 이다", ({ now, expected }) => {
    // When
    const result = resolveAt(now, SEOUL, draft({ date: { kind: "MONTH_END", amount: 1 } }));

    // Then
    expect(result.startDate).toBe(expected);
  });

  it.each([
    { name: "윤년 1월 31일", now: "2028-01-31T03:00:00Z", expected: "2028-02-29" },
    { name: "평년 1월 31일", now: "2027-01-31T03:00:00Z", expected: "2027-02-28" },
    { name: "3월 31일", now: "2028-03-31T03:00:00Z", expected: "2028-04-30" },
    { name: "윤일 2월 29일", now: "2028-02-29T03:00:00Z", expected: "2028-03-29" },
  ])(
    "Given $name When 다음 달 같은 날 Then 없는 날짜는 그 달 말일로 맞춰 $expected 이다",
    ({ now, expected }) => {
      // When
      const result = resolveAt(now, SEOUL, draft({ date: { kind: "OFFSET_MONTHS", amount: 1 } }));

      // Then
      expect(result.startDate).toBe(expected);
    },
  );

  it("Given 윤일 직후 When 2월 29일(월·일만 지정)을 말하면 Then 다음 윤년 2월 29일이다", () => {
    // When
    const result = resolveAt(
      "2028-03-01T03:00:00Z",
      SEOUL,
      draft({ date: { kind: "CALENDAR_DATE", month: 2, day: 29 } }),
    );

    // Then
    expect(result.startDate).toBe("2032-02-29");
  });

  it("Given 평년 When 2월 29일을 연도까지 말하면 Then 없는 날짜라 INVALID_DATE 경고를 남긴다", () => {
    // When
    const result = resolveAt(
      "2027-02-01T03:00:00Z",
      SEOUL,
      draft({ date: { kind: "CALENDAR_DATE", year: 2027, month: 2, day: 29 } }),
    );

    // Then
    expect(result.warnings).toContain("INVALID_DATE");
  });
});

describe("resolveTodoSchedule — ISO 53주차 (2026-12-28 ~ 2027-01-03)", () => {
  const nextFriday = draft({ date: { kind: "WEEKDAY", weekday: "FRI", weekOffset: 1 } });

  it.each([
    { name: "12-24(목)", now: "2026-12-24T03:00:00Z", expected: "2027-01-01" },
    { name: "12-28(월, 53주 첫날)", now: "2026-12-28T03:00:00Z", expected: "2027-01-08" },
    { name: "12-14(월, 51주)", now: "2026-12-14T03:00:00Z", expected: "2026-12-25" },
    { name: "2027-01-03(일, 53주 마지막 날)", now: "2027-01-03T03:00:00Z", expected: "2027-01-08" },
  ])("Given 서울 $name When 다음 주 금요일 Then $expected 이다", ({ now, expected }) => {
    // When
    const result = resolveAt(now, SEOUL, nextFriday);

    // Then
    expect(result.startDate).toBe(expected);
  });

  it("Given 53주 월요일 When 다음 주 월요일 Then 새해 첫 월요일 1월 4일이다", () => {
    // When
    const result = resolveAt(
      "2026-12-28T03:00:00Z",
      SEOUL,
      draft({ date: { kind: "WEEKDAY", weekday: "MON", weekOffset: 1 } }),
    );

    // Then
    expect(result.startDate).toBe("2027-01-04");
  });

  it("Given 12-24 When 다음 주 반복 Then 53주 월~일이 시작·종료이다", () => {
    // When
    const result = resolveAt(
      "2026-12-24T03:00:00Z",
      SEOUL,
      draft({ repeat: { pattern: "NEXT_WEEK" } }),
    );

    // Then
    expect(result.startDate).toBe("2026-12-28");
    expect(result.recurrence?.endDate).toBe("2027-01-03");
  });

  it("Given 12-24 When 다다음 주 반복 Then 2027년 1주차(1월 4일 ~ 10일)이다", () => {
    // When
    const result = resolveAt(
      "2026-12-24T03:00:00Z",
      SEOUL,
      draft({ repeat: { pattern: "WEEK_AFTER_NEXT" } }),
    );

    // Then
    expect(result.startDate).toBe("2027-01-04");
    expect(result.recurrence?.endDate).toBe("2027-01-10");
  });

  describe("같은 순간(2027-01-03T16:00Z)의 연말·연초 경계: 서울 월 01:00 vs LA 일 08:00", () => {
    const INSTANT = "2027-01-03T16:00:00Z";

    it.each([
      { zone: SEOUL, expected: "2027-01-05" },
      { zone: LOS_ANGELES, expected: "2027-01-04" },
    ])("When 내일 Then $zone 은 $expected 이다", ({ zone, expected }) => {
      // When
      const result = resolveAt(INSTANT, zone, tomorrow);

      // Then
      expect(result.startDate).toBe(expected);
    });

    // 서울은 새 ISO 주, LA는 53주 마지막 날이라 "이번 주"가 갈린다. LA의 금요일은 이미 지나 다음 금요일이다.
    it.each([
      { zone: SEOUL, weekday: "FRI", expected: "2027-01-08" },
      { zone: LOS_ANGELES, weekday: "FRI", expected: "2027-01-08" },
      { zone: SEOUL, weekday: "SUN", expected: "2027-01-10" },
      { zone: LOS_ANGELES, weekday: "SUN", expected: "2027-01-03" },
    ] as const)(
      "When 이번 주 $weekday Then $zone 은 $expected 이다",
      ({ zone, weekday, expected }) => {
        // When
        const result = resolveAt(
          INSTANT,
          zone,
          draft({ date: { kind: "WEEKDAY", weekday, weekOffset: 0 } }),
        );

        // Then
        expect(result.startDate).toBe(expected);
      },
    );
  });
});

describe("resolveTodoSchedule — LA 서머타임 경계", () => {
  const tomorrowNineAm = draft({
    date: { kind: "OFFSET_DAYS", amount: 1 },
    time: { hour: 9, minute: 0, meridiem: "AM" },
  });

  it.each([
    {
      name: "봄 전환 전날 저녁(2028-03-11 20:00 PST)",
      now: "2028-03-12T04:00:00Z",
      date: "2028-03-12",
    },
    { name: "봄 전환일 01:30 PST", now: "2028-03-12T09:30:00Z", date: "2028-03-13" },
    { name: "봄 전환일 12:00 PDT", now: "2028-03-12T19:00:00Z", date: "2028-03-13" },
    { name: "가을 전환일 00:30 PDT", now: "2028-11-05T07:30:00Z", date: "2028-11-06" },
    { name: "가을 전환 직후 01:30 PST", now: "2028-11-05T09:30:00Z", date: "2028-11-06" },
    { name: "가을 전환일 23:00 PST", now: "2028-11-06T07:00:00Z", date: "2028-11-06" },
  ])("Given $name When 내일 오전 9시 Then $date 09:00 이다", ({ now, date }) => {
    // When
    const result = resolveAt(now, LOS_ANGELES, tomorrowNineAm);

    // Then
    expect(result.startDate).toBe(date);
    expect(result.scheduledTime).toBe("09:00");
    expect(result.isAllDay).toBe(false);
  });

  it.each([
    { name: "봄 전환일(23시간) 00:00", now: "2028-03-12T08:00:00Z", expected: "2028-03-13" },
    { name: "가을 전환일(25시간) 00:00", now: "2028-11-05T07:00:00Z", expected: "2028-11-06" },
  ])("Given $name When 내일 Then 달력 날짜로 $expected 이다", ({ now, expected }) => {
    // When
    const result = resolveAt(now, LOS_ANGELES, tomorrow);

    // Then
    expect(result.startDate).toBe(expected);
  });

  it("Given 봄 전환일 01:45 PST When 30분 뒤 Then 존재하지 않는 02:15가 아니라 03:15이다", () => {
    // When
    const result = resolveAt(
      "2028-03-12T09:45:00Z",
      LOS_ANGELES,
      draft({ time: { relativeMinutes: 30 } }),
    );

    // Then
    expect(result.startDate).toBe("2028-03-12");
    expect(result.scheduledTime).toBe("03:15");
  });

  it("Given 가을 전환일 01:30 PDT When 60분 뒤 Then 한 시간이 반복되어 01:30 PST이다", () => {
    // When
    const result = resolveAt(
      "2028-11-05T08:30:00Z",
      LOS_ANGELES,
      draft({ time: { relativeMinutes: 60 } }),
    );

    // Then
    expect(result.startDate).toBe("2028-11-05");
    expect(result.scheduledTime).toBe("01:30");
  });

  it("Given 가을 전환일 23:30 PST When 60분 뒤 Then 다음 날 00:30이다", () => {
    // When
    const result = resolveAt(
      "2028-11-06T07:30:00Z",
      LOS_ANGELES,
      draft({ time: { relativeMinutes: 60 } }),
    );

    // Then
    expect(result.startDate).toBe("2028-11-06");
    expect(result.scheduledTime).toBe("00:30");
  });
});

describe("resolveTodoSchedule — 자정 경계 (서울 2028-02-28 → 02-29)", () => {
  it.each([
    { name: "오전 12시로 적은", time: { hour: 12, minute: 0, meridiem: "AM" } },
    { name: "0시로 적은", time: { hour: 0, minute: 0, meridiem: "NONE" } },
    { name: "밤과 함께 12시로 적은", time: { hour: 12, meridiem: "NONE", partOfDay: "NIGHT" } },
  ] as const)("$name 오늘 밤 12시는 지난 오늘 0시가 아니라 다음 날 0시다", ({ time }) => {
    // Given
    const spoken = draft({ date: { kind: "TODAY" }, time });

    // When
    const result = resolveAt("2028-02-28T03:00:00Z", SEOUL, spoken);

    // Then
    expect(result).toMatchObject({ startDate: "2028-02-29", scheduledTime: "00:00" });
  });

  it.each([
    { name: "막 0시가 됐을 때", now: "2028-02-27T15:00:00Z", expected: "2028-02-29" },
    { name: "0시 1분 전", now: "2028-02-27T14:59:00Z", expected: "2028-02-28" },
  ])("$name 말한 오늘 0시는 다음에 오는 0시다", ({ now, expected }) => {
    // Given
    const spoken = draft({ date: { kind: "TODAY" }, time: { hour: 0, minute: 0 } });

    // When
    const result = resolveAt(now, SEOUL, spoken);

    // Then
    expect(result).toMatchObject({ startDate: expected, scheduledTime: "00:00" });
  });

  it("오늘은 사용자 시간대로 정한다", () => {
    // Given
    const spoken = draft({ date: { kind: "TODAY" }, time: { hour: 0, minute: 0 } });
    const now = "2028-02-28T03:00:00Z";

    // When
    const [seoul, losAngeles] = [SEOUL, LOS_ANGELES].map((zone) => resolveAt(now, zone, spoken));

    // Then
    expect(seoul?.startDate).toBe("2028-02-29");
    expect(losAngeles?.startDate).toBe("2028-02-28");
  });

  it.each([
    {
      name: "오늘 하루 종일",
      spoken: draft({ date: { kind: "TODAY" } }),
      expected: { startDate: "2028-02-28", scheduledTime: null },
    },
    {
      name: "내일 0시",
      spoken: draft({ date: { kind: "OFFSET_DAYS", amount: 1 }, time: { hour: 0, minute: 0 } }),
      expected: { startDate: "2028-02-29", scheduledTime: "00:00" },
    },
    {
      name: "내일 밤 12시",
      spoken: draft({
        date: { kind: "OFFSET_DAYS", amount: 1 },
        time: { hour: 12, meridiem: "NONE", partOfDay: "NIGHT" },
      }),
      expected: { startDate: "2028-03-01", scheduledTime: "00:00" },
    },
  ])("[$name]은 오늘 0시 규칙이 바꾸지 않는다", ({ spoken, expected }) => {
    // Given
    const now = "2028-02-28T03:00:00Z";

    // When
    const result = resolveAt(now, SEOUL, spoken);

    // Then
    expect(result).toMatchObject(expected);
  });

  // 23:59:59 KST = 14:59:59Z, 00:00:00 KST = 15:00:00Z
  it.each([
    { name: "23:59:59", now: "2028-02-28T14:59:59Z", today: "2028-02-28", next: "2028-02-29" },
    { name: "00:00:00", now: "2028-02-28T15:00:00Z", today: "2028-02-29", next: "2028-03-01" },
  ])("Given 서울 $name When 오늘·내일 Then [$today]·$next 이다", ({ now, today, next }) => {
    // When
    const todayResult = resolveAt(now, SEOUL, draft({ date: { kind: "TODAY" } }));
    const tomorrowResult = resolveAt(now, SEOUL, tomorrow);

    // Then
    expect(todayResult.startDate).toBe(today);
    expect(tomorrowResult.startDate).toBe(next);
  });

  it("Given 서울 23:59:59 When 날짜 없이 30분 뒤 Then 다음 날 00:29이다", () => {
    // When
    const result = resolveAt(
      "2028-02-28T14:59:59Z",
      SEOUL,
      draft({ time: { relativeMinutes: 30 } }),
    );

    // Then
    expect(result.startDate).toBe("2028-02-29");
    expect(result.scheduledTime).toBe("00:29");
  });

  it("Given 서울 00:00:00 When 날짜 없이 30분 뒤 Then 같은 날 00:30이다", () => {
    // When
    const result = resolveAt(
      "2028-02-28T15:00:00Z",
      SEOUL,
      draft({ time: { relativeMinutes: 30 } }),
    );

    // Then
    expect(result.startDate).toBe("2028-02-29");
    expect(result.scheduledTime).toBe("00:30");
  });

  it.each([
    { name: "23:59:59", now: "2028-02-28T14:59:59Z", date: "2028-02-29" },
    { name: "00:00:00", now: "2028-02-28T15:00:00Z", date: "2028-03-01" },
  ])("Given 서울 $name When 오늘 자정 Then $date 00:00 이다", ({ now, date }) => {
    // When
    const result = resolveAt(
      now,
      SEOUL,
      draft({ date: { kind: "TODAY" }, time: { partOfDay: "MIDNIGHT" } }),
    );

    // Then
    expect(result.startDate).toBe(date);
    expect(result.scheduledTime).toBe("00:00");
  });

  it.each([
    { name: "LA 23:59:59", now: "2028-03-13T06:59:59Z", date: "2028-03-13" },
    { name: "LA 00:00:00", now: "2028-03-13T07:00:00Z", date: "2028-03-14" },
  ])("Given 서머타임 직후 $name When 내일 Then $date 이다", ({ now, date }) => {
    // When
    const result = resolveAt(now, LOS_ANGELES, tomorrow);

    // Then
    expect(result.startDate).toBe(date);
  });
});

describe("resolveTodoSchedule — 모델이 낸 범위 밖의 큰 수", () => {
  // 서울 2026-11-10(화) 12:00
  const NOW = "2026-11-10T03:00:00Z";

  it.each([
    { name: "Temporal 달력 범위를 넘는 일수", date: { kind: "OFFSET_DAYS", amount: 400_000_000 } },
    { name: "다섯 자리 연도가 되는 내년 초", date: { kind: "YEAR_START", amount: 8000 } },
    {
      name: "다섯 자리 연도의 날짜",
      date: { kind: "CALENDAR_DATE", year: 12_026, month: 1, day: 1 },
    },
  ] as const)("[$name]은 오늘과 INVALID_DATE 경고로 본다", ({ date }) => {
    // Given
    const input = draft({ date });
    // When
    const result = resolveAt(NOW, SEOUL, input);
    // Then
    expect({ startDate: result.startDate, warnings: result.warnings }).toEqual({
      startDate: "2026-11-10",
      warnings: ["INVALID_DATE"],
    });
  });

  it("범위를 넘는 반복 기간은 말하지 않은 끝으로 보고 경고한다", () => {
    // Given
    const input = draft({
      repeat: { pattern: "DAILY", forDuration: { amount: 400_000_000, unit: "DAY" } },
    });
    // When
    const result = resolveAt(NOW, SEOUL, input);
    // Then
    expect({ repeat: result.repeat, warnings: result.warnings }).toEqual({
      repeat: { frequency: "DAILY", end: { type: "NEVER" } },
      warnings: ["REPEAT_END_NOT_AFTER_START"],
    });
  });

  it("범위를 넘는 'N분 뒤'는 시각을 읽지 못한 것으로 본다", () => {
    // Given
    const input = draft({ time: { relativeMinutes: 900_000_000_000 } });
    // When
    const result = resolveAt(NOW, SEOUL, input);
    // Then
    expect({ scheduledTime: result.scheduledTime, warnings: result.warnings }).toEqual({
      scheduledTime: null,
      warnings: ["INVALID_TIME"],
    });
  });
});
