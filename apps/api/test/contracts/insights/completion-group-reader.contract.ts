import type {
  CompletionGroupQuery,
  CompletionGroupReaderPort,
} from "#api/modules/insights/daily-completions/application/ports/completion-group.reader.port";
import type { DailyCompletion } from "#api/modules/insights/daily-completions/domain/daily-completion.aggregate";
import { tallyDailyCompletions } from "#api/modules/insights/daily-completions/domain/daily-completion.domain-service";
import { DateRange } from "#api/modules/insights/daily-completions/domain/date-range.vo";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { Timezone } from "#api/shared/domain/time/timezone.vo";
import { localDateOf } from "#api/shared/domain/time/zoned-time";
import {
  calendarDate,
  createDateRangeFixture,
  createTodoSeedFixture,
  DAILY_COMPLETION_FIXTURE_FRIEND_ID,
  DAILY_COMPLETION_FIXTURE_USER_ID,
  type TodoSeed,
} from "#test/fixtures/insights/daily-completion.fixture";

const USER = UserId.reconstitute(DAILY_COMPLETION_FIXTURE_USER_ID);

function summariesOf(completions: readonly DailyCompletion[]) {
  return completions.map((completion) => {
    const { date, totalTodos, completedTodos, categoryBreakdown } = completion.toPrimitives();
    return {
      date: date.toString(),
      totalTodos,
      completedTodos,
      categoryBreakdown,
    };
  });
}

function countsOf(completions: readonly DailyCompletion[]) {
  return completions.map((completion) => {
    const { date, totalTodos, completedTodos } = completion.toPrimitives();
    return [date.toString(), totalTodos, completedTodos];
  });
}

function todo(startDate: string, overrides: Partial<TodoSeed> = {}): TodoSeed {
  return createTodoSeedFixture({ startDate: calendarDate(startDate), ...overrides });
}

function span(startDate: string, endDate: string, overrides: Partial<TodoSeed> = {}): TodoSeed {
  return todo(startDate, { endDate: calendarDate(endDate), ...overrides });
}

// 묶는 방식은 구현마다 달라(SQL GROUP BY·한 개씩) 조회 결과를 같은 도메인 규칙으로 날짜별로 펼쳐 비교한다
function countByDay(reader: CompletionGroupReaderPort) {
  return {
    listByDateRange: async (query: CompletionGroupQuery): Promise<DailyCompletion[]> =>
      tallyDailyCompletions({ ...query, groups: await reader.listByDateRange(query) }),
    listPublicByDateRange: async (query: CompletionGroupQuery): Promise<DailyCompletion[]> =>
      tallyDailyCompletions({ ...query, groups: await reader.listPublicByDateRange(query) }),
  };
}

export function describeCompletionGroupReaderContract(
  createReader: (todos: readonly TodoSeed[]) => Promise<CompletionGroupReaderPort>,
): void {
  describe("할 일 완료 묶음 조회 계약", () => {
    it("구간 양끝 날짜를 포함해 날짜 오름차순으로 세고 구간 밖과 다른 사용자의 할 일은 뺀다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          todo("2026-01-31", { completed: true }),
          todo("2026-01-31", { categoryId: 2, categoryColor: "#4A90D9" }),
          todo("2026-01-01", { completed: true }),
          todo("2026-01-01", { completed: true }),
          todo("2025-12-31", { completed: true }),
          todo("2026-02-01", { completed: true }),
          todo("2026-01-15", { userId: DAILY_COMPLETION_FIXTURE_FRIEND_ID, categoryId: 9 }),
        ]),
      );

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-01", "2026-01-31"),
      });

      // Then
      expect(summariesOf(completions)).toEqual([
        {
          date: "2026-01-01",
          totalTodos: 2,
          completedTodos: 2,
          categoryBreakdown: [
            { categoryId: 1, color: "#FF6B43", totalTodos: 2, completedTodos: 2 },
          ],
        },
        {
          date: "2026-01-31",
          totalTodos: 2,
          completedTodos: 1,
          categoryBreakdown: [
            { categoryId: 1, color: "#FF6B43", totalTodos: 1, completedTodos: 1 },
            { categoryId: 2, color: "#4A90D9", totalTodos: 1, completedTodos: 0 },
          ],
        },
      ]);
    });

    it("친구에게 보이는 조회는 공개 할 일만 센다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          todo("2026-01-15", { completed: true }),
          todo("2026-01-15", { isPublic: false }),
        ]),
      );

      // When
      const completions = await counter.listPublicByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-01", "2026-01-31"),
      });

      // Then
      expect(summariesOf(completions)).toEqual([
        {
          date: "2026-01-15",
          totalTodos: 1,
          completedTodos: 1,
          categoryBreakdown: [
            { categoryId: 1, color: "#FF6B43", totalTodos: 1, completedTodos: 1 },
          ],
        },
      ]);
    });

    it("색이 같은 두 카테고리의 할 일은 카테고리마다 따로 센다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          todo("2026-01-15", { categoryId: 2 }),
          todo("2026-01-15", { categoryId: 1, completed: true }),
        ]),
      );

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-15", "2026-01-15"),
      });

      // Then
      expect(completions[0]?.toPrimitives()).toMatchObject({
        categoryColors: ["#FF6B43"],
        categoryBreakdown: [
          { categoryId: 1, color: "#FF6B43", totalTodos: 1, completedTodos: 1 },
          { categoryId: 2, color: "#FF6B43", totalTodos: 1, completedTodos: 0 },
        ],
      });
    });

    it("할 일이 없는 구간은 빈 목록이다", async () => {
      // Given
      const counter = countByDay(await createReader([todo("2026-03-01")]));

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-01", "2026-01-31"),
      });

      // Then
      expect(completions).toEqual([]);
    });

    it("여러 날 할 일은 시작 전 날에는 없고 시작일·기간 안·종료일에 모두 세며 종료 다음 날에는 없다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          span("2026-01-28", "2026-01-30", { completed: true }),
          todo("2026-01-29"),
        ]),
      );

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-26", "2026-02-02"),
      });

      // Then
      expect(countsOf(completions)).toEqual([
        ["2026-01-28", 1, 1],
        ["2026-01-29", 2, 1],
        ["2026-01-30", 1, 1],
      ]);
    });

    it("하루짜리 할 일과 시작일·종료일이 같은 할 일은 그날에만 센다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          todo("2026-01-15", { completed: true }),
          span("2026-01-20", "2026-01-20"),
        ]),
      );

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-14", "2026-01-21"),
      });

      // Then
      expect(countsOf(completions)).toEqual([
        ["2026-01-15", 1, 1],
        ["2026-01-20", 1, 0],
      ]);
    });

    it("월 경계에 걸친 할 일은 앞 달 조회의 말일과 다음 달 조회의 1일에 모두 센다", async () => {
      // Given
      const counter = countByDay(await createReader([span("2026-11-30", "2026-12-01")]));

      // When
      const november = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-11-01", "2026-11-30"),
      });
      const december = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-12-01", "2026-12-31"),
      });

      // Then
      expect(countsOf(november)).toEqual([["2026-11-30", 1, 0]]);
      expect(countsOf(december)).toEqual([["2026-12-01", 1, 0]]);
    });

    it("서울과 LA가 다른 날짜를 보는 같은 순간에도 각자 앱이 보낸 달력 날짜에 센다", async () => {
      // Given
      const counter = countByDay(await createReader([span("2026-11-30", "2026-12-01")]));
      const instant = Temporal.Instant.from("2026-11-30T16:30:00Z");
      const seoulToday = localDateOf(instant, Timezone.reconstitute("Asia/Seoul"));
      const laToday = localDateOf(instant, Timezone.create("America/Los_Angeles"));

      // When
      const seoul = await counter.listByDateRange({
        userId: USER,
        range: DateRange.create(seoulToday, seoulToday),
      });
      const la = await counter.listByDateRange({
        userId: USER,
        range: DateRange.create(laToday, laToday),
      });

      // Then
      expect([seoulToday.toString(), laToday.toString()]).toEqual(["2026-12-01", "2026-11-30"]);
      expect(countsOf(seoul)).toEqual([["2026-12-01", 1, 0]]);
      expect(countsOf(la)).toEqual([["2026-11-30", 1, 0]]);
    });

    it("끝이 아주 먼 할 일도 조회 구간 안의 날만 펼친다", async () => {
      // Given
      const counter = countByDay(
        await createReader([span("2020-01-01", "2099-12-31", { completed: true })]),
      );

      // When
      const completions = await counter.listByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-02-01", "2026-02-28"),
      });

      // Then
      expect(completions).toHaveLength(28);
      expect(countsOf(completions).at(0)).toEqual(["2026-02-01", 1, 1]);
      expect(countsOf(completions).at(-1)).toEqual(["2026-02-28", 1, 1]);
    });

    it("친구 조회도 공개 여러 날 할 일만 기간의 모든 날에 세고 다른 사용자의 할 일은 섞지 않는다", async () => {
      // Given
      const counter = countByDay(
        await createReader([
          span("2026-01-05", "2026-01-06", { completed: true }),
          span("2026-01-05", "2026-01-07", { isPublic: false }),
          span("2026-01-05", "2026-01-06", {
            userId: DAILY_COMPLETION_FIXTURE_FRIEND_ID,
            categoryId: 9,
          }),
        ]),
      );

      // When
      const completions = await counter.listPublicByDateRange({
        userId: USER,
        range: createDateRangeFixture("2026-01-01", "2026-01-31"),
      });

      // Then
      expect(countsOf(completions)).toEqual([
        ["2026-01-05", 1, 1],
        ["2026-01-06", 1, 1],
      ]);
    });
  });
}
