import {
  computeCategoryBreakdown,
  computeDailyCompletions,
  computeDayPatterns,
  computeStreakDays,
  orderTimePatterns,
  assembleAggregatedData,
  countPerfectDays,
  FALLBACK_CATEGORY_COLOR,
  findPeakHour,
} from "./report-aggregation.domain-service.js";

function day(date: string, total: number, completed: number) {
  return { date: Temporal.PlainDate.from(date), total, completed };
}

describe("사용자 현지 날짜와 연속 달성일", () => {
  it("월요일 합계는 두 주를 더하고 기록이 없는 요일은 0으로 둔다", () => {
    // Given
    const records = [day("2026-03-09", 3, 1), day("2026-03-16", 1, 1)];

    // When
    const patterns = computeDayPatterns(records);

    // Then
    expect(patterns.find((pattern) => pattern.day === "MON")).toEqual({
      day: "MON",
      total: 4,
      completed: 2,
      rate: 50,
    });
    expect(patterns.find((pattern) => pattern.day === "SUN")?.total).toBe(0);
  });

  it.each(["Asia/Seoul", "America/Los_Angeles", "America/New_York"])(
    "%s에서 현지 자정으로 잡은 한 주의 첫날과 마지막 날을 모두 센다",
    (timezone) => {
      // Given
      const localMidnight = (date: string) =>
        new Date(Temporal.PlainDate.from(date).toZonedDateTime(timezone).epochMilliseconds);
      const period = {
        startDate: localMidnight("2026-03-02"),
        endDate: localMidnight("2026-03-09"),
        timezone,
      };
      const inputs = {
        dailyCounts: [day("2026-03-02", 1, 1), day("2026-03-08", 1, 1)],
        previousTotal: 0,
        previousCompleted: 0,
        categoryCounts: [],
        categories: [],
        completionHours: [],
      };

      // When
      const report = assembleAggregatedData(inputs, period, "기타");

      // Then
      expect(report.streakDays).toBe(2);
      expect(report.dailyCompletions).toHaveLength(7);
      expect(report.dailyCompletions[0]?.date.toString()).toBe("2026-03-02");
      expect(report.dailyCompletions.at(-1)?.date.toString()).toBe("2026-03-08");
    },
  );

  it("할 일이 없는 날은 건너뛰고 가장 최근에 미완료한 날에서 연속 달성이 끊긴다", () => {
    // Given
    const days = [day("2026-03-13", 1, 1), day("2026-03-14", 2, 1), day("2026-03-15", 0, 0)];

    // When
    const streak = computeStreakDays(days);

    // Then
    expect(streak).toBe(0);
  });
});

describe("카테고리별 집계", () => {
  it("완료 수를 카테고리에 붙이고 전체 수 내림차순, 동률은 입력 순서로 정렬한다", () => {
    // Given
    const groups = [
      { categoryId: 1, total: 2, completed: 0 },
      { categoryId: 2, total: 4, completed: 1 },
      { categoryId: 3, total: 2, completed: 0 },
    ];
    const categories = [
      { id: 1, name: "업무", color: "#111111", icon: "paw" as const },
      { id: 2, name: "운동", color: "#222222", icon: null },
    ];

    // When
    const breakdown = computeCategoryBreakdown(groups, categories, "기타");

    // Then
    expect(breakdown).toEqual([
      { name: "운동", color: "#222222", icon: null, total: 4, completed: 1, rate: 25 },
      { name: "업무", color: "#111111", icon: "paw", total: 2, completed: 0, rate: 0 },
      { name: "기타", color: "#808080", icon: null, total: 2, completed: 0, rate: 0 },
    ]);
  });

  it.each([
    { language: "ko", fallbackName: "기타" },
    { language: "en", fallbackName: "Other" },
  ])("지운 카테고리는 넘긴 $language 라벨과 회색으로 집계한다", ({ fallbackName }) => {
    // Given
    const groups = [{ categoryId: 9, total: 2, completed: 0 }];

    // When
    const breakdown = computeCategoryBreakdown(groups, [], fallbackName);

    // Then
    expect(breakdown).toEqual([
      {
        name: fallbackName,
        color: FALLBACK_CATEGORY_COLOR,
        icon: null,
        total: 2,
        completed: 0,
        rate: 0,
      },
    ]);
  });
});

describe("computeDailyCompletions", () => {
  it.each([
    ["주간", "2026-11-09", "2026-11-15", 7],
    ["윤년 2월 월간", "2028-02-01", "2028-02-29", 29],
    ["평년 2월 월간", "2027-02-01", "2027-02-28", 28],
    ["31일 달 월간", "2026-10-01", "2026-10-31", 31],
    ["해를 넘기는 ISO 주", "2026-12-28", "2027-01-03", 7],
    ["미국 DST가 끝나는 주", "2026-10-26", "2026-11-01", 7],
  ])("%s는 첫날부터 마지막 날까지 하루씩 채운다", (_title, first, last, dayCount) => {
    // Given
    const period = {
      firstDay: Temporal.PlainDate.from(first),
      lastDay: Temporal.PlainDate.from(last),
    };

    // When
    const result = computeDailyCompletions([], period);

    // Then
    expect(result).toHaveLength(dayCount);
    expect(result[0]?.date.toString()).toBe(first);
    expect(result.at(-1)?.date.toString()).toBe(last);
  });

  it("기록 없는 날은 0이고 합이 전체 할 일 수와 같다", () => {
    // Given
    const counts = [day("2026-12-29", 3, 1), day("2027-01-02", 2, 0)];
    const period = {
      firstDay: Temporal.PlainDate.from("2026-12-28"),
      lastDay: Temporal.PlainDate.from("2027-01-03"),
    };

    // When
    const result = computeDailyCompletions(counts, period);

    // Then
    expect(result.map(({ date, total, completed }) => [date.toString(), total, completed])).toEqual(
      [
        ["2026-12-28", 0, 0],
        ["2026-12-29", 3, 1],
        ["2026-12-30", 0, 0],
        ["2026-12-31", 0, 0],
        ["2027-01-01", 0, 0],
        ["2027-01-02", 2, 0],
        ["2027-01-03", 0, 0],
      ],
    );
    expect(result.reduce((sum, item) => sum + item.total, 0)).toBe(5);
  });
});

describe("주로 끝낸 시간", () => {
  it("같은 수의 시간대는 이른 시간이 먼저이고 주로 끝낸 시간도 그 시간이다", () => {
    // Given
    const counts = [
      { hour: 21, count: 2 },
      { hour: 7, count: 2 },
      { hour: 12, count: 1 },
    ];

    // When
    const patterns = orderTimePatterns(counts);

    // Then
    expect(patterns).toEqual([
      { hour: 7, count: 2 },
      { hour: 21, count: 2 },
      { hour: 12, count: 1 },
    ]);
    expect(findPeakHour(patterns)).toBe(7);
  });

  it("저장 순서가 달라도 같은 시간을 고르고 끝낸 할 일이 없으면 null이다", () => {
    // When
    const stored = findPeakHour([
      { hour: 21, count: 2 },
      { hour: 7, count: 2 },
    ]);
    const empty = findPeakHour([]);

    // Then
    expect({ stored, empty }).toEqual({ stored: 7, empty: null });
  });
});

describe("완벽한 날", () => {
  it("할 일이 있고 모두 끝낸 날만 세고 날짜별 값이 없는 옛 리포트는 null이다", () => {
    // Given
    const days = [
      day("2026-03-16", 2, 2),
      day("2026-03-17", 0, 0),
      day("2026-03-18", 3, 2),
      day("2026-03-19", 1, 1),
    ];

    // When
    const counted = countPerfectDays(days);
    const legacy = countPerfectDays(null);

    // Then
    expect({ counted, legacy }).toEqual({ counted: 2, legacy: null });
  });
});
