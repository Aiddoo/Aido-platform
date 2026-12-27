import { TodoTitle } from "#api/modules/planning/shared/domain/todo-title.vo";
import { TodoSeriesId } from "#api/modules/planning/todo-series/domain/todo-series-id.vo";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryTodoSeriesCatchUpThrottle } from "#test/doubles/planning/in-memory-todo-series-catch-up-throttle";
import { createPlanningTodoFixture } from "#test/fixtures/planning/planning-todos.fixture";

import { RepeatRule } from "../../domain/repeat-rule.vo.js";
import { TodoSeries } from "../../domain/todo-series.aggregate.js";
import { TodoSeriesLogEvent } from "../todo-series.log-events.js";
import {
  TODO_SERIES_CATCH_UP_BUDGET,
  CatchUpTodoSeriesUseCase,
} from "./catch-up-todo-series.use-case.js";
import { MaterializeTodoSeriesUseCase } from "./materialize-todo-series.use-case.js";

const AT = new Date("2026-11-05T03:00:00.000Z");
const LAST_MOVED_AT = new Date("2026-06-01T00:00:00.000Z");

describe("복귀 회차 채우기", () => {
  let fixture: ReturnType<typeof createPlanningTodoFixture>;
  let dueRunner: MaterializeTodoSeriesUseCase;
  let throttle: InMemoryTodoSeriesCatchUpThrottle;

  beforeEach(() => {
    fixture = createPlanningTodoFixture({
      now: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
    });
    throttle = new InMemoryTodoSeriesCatchUpThrottle();
    dueRunner = new MaterializeTodoSeriesUseCase({
      clock: fixture.clock,
      seriesRepository: fixture.todoSeriesRepository,
      materializer: fixture.occurrenceMaterializer,
      effects: fixture.seriesEffects,
      unitOfWork: fixture.unitOfWork,
      mutationLock: fixture.mutationLock,
    });
  });

  function catchUp(overrides: { deadlineMs?: number } = {}) {
    return new CatchUpTodoSeriesUseCase({
      clock: fixture.clock,
      seriesRepository: fixture.todoSeriesRepository,
      seriesOwner: fixture.seriesOwner,
      throttle,
      dueRunner,
      logger: fixture.logger,
      ...overrides,
    });
  }

  async function seedStale(id: string, nextOccurrenceDate = "2026-08-30") {
    const series = TodoSeries.reconstitute({
      ...TodoSeries.create({
        id: TodoSeriesId.reconstitute(id),
        userId: UserId.reconstitute(fixture.userId),
        categoryId: 1,
        title: TodoTitle.create("물 마시기"),
        priority: "NONE",
        reminderMinutes: null,
        visibility: "PUBLIC",
        scheduledLocalTime: null,
        timezone: "UTC",
        rule: RepeatRule.create({ frequency: "DAILY", end: { type: "NEVER" } }),
        startDate: Temporal.PlainDate.from("2026-03-01"),
        checklistTemplate: [],
        now: Temporal.Instant.fromEpochMilliseconds(LAST_MOVED_AT.getTime()),
      }).toPrimitives(),
      nextOccurrenceDate: Temporal.PlainDate.from(nextOccurrenceDate),
    });
    await fixture.todoSeriesRepository.insert(series);
  }

  it("뒤처진 규칙을 오늘부터 채우고 지난 날은 만들지 않는다", async () => {
    // Given
    await seedStale("series-1");
    // When
    await catchUp().execute(fixture.userId);
    // Then
    expect(fixture.records.size).toBe(91);
    const dates = [...fixture.records.values()].map((todo) => todo.occurrenceDate?.toString());
    expect(dates).toContain("2026-11-05");
    expect(dates).not.toContain("2026-11-04");
    expect(fixture.logger.messages).toContainEqual(
      expect.objectContaining({
        event: TodoSeriesLogEvent.CATCH_UP_COMPLETED,
        seriesCount: 1,
        createdCount: 91,
      }),
    );
  });

  it("커서가 앞서 있으면 쓰지 않고 같은 날 다시 조회하지 않는다", async () => {
    // Given
    await seedStale("series-1", "2027-02-04");
    const service = catchUp();
    // When
    await service.execute(fixture.userId);
    await service.execute(fixture.userId);
    await service.execute(fixture.userId);
    // Then
    expect(fixture.todoSeriesRepository.behindQueries).toHaveLength(1);
    expect(fixture.records.size).toBe(0);
    expect(fixture.logger.messages).toEqual([]);
  });

  it("서버 두 대가 기록을 함께 쓰면 한 사람을 하루에 한 번만 조회한다", async () => {
    // Given
    const firstServer = catchUp();
    const secondServer = catchUp();
    // When
    await firstServer.execute(fixture.userId);
    await secondServer.execute(fixture.userId);
    // Then
    expect(fixture.todoSeriesRepository.behindQueries).toHaveLength(1);
  });

  it("기록은 사람마다 따로라 다른 사람은 조회한다", async () => {
    // Given
    const service = catchUp();
    // When
    await service.execute(fixture.userId);
    await service.execute("another-user");
    // Then
    expect(fixture.todoSeriesRepository.behindQueries.map(({ userId }) => userId.value)).toEqual([
      fixture.userId,
      "another-user",
    ]);
  });

  it("캐시가 죽으면 요청마다 조회하지만 오늘 회차는 그대로 채운다", async () => {
    // Given
    await seedStale("series-1");
    throttle.isDown = true;
    const service = catchUp();
    // When
    await service.execute(fixture.userId);
    await service.execute(fixture.userId);
    // Then
    expect(fixture.todoSeriesRepository.behindQueries).toHaveLength(2);
    expect(fixture.records.size).toBe(91);
  });

  it("UTC 날짜가 바뀌면 다시 한 번 조회한다", async () => {
    // Given
    const service = catchUp();
    await service.execute(fixture.userId);
    fixture.clock.advanceBy({ hours: 21 });
    // When
    await service.execute(fixture.userId);
    // Then
    const queries = fixture.todoSeriesRepository.behindQueries;
    expect(queries).toHaveLength(2);
    expect(queries.at(-1)).toEqual({
      userId: UserId.reconstitute(fixture.userId),
      through: Temporal.PlainDate.from("2026-11-07"),
    });
  });

  it("UTC 날짜가 하루 늦은 시간대의 오늘도 조회 범위에 넣는다", async () => {
    // Given
    fixture.clock.advanceBy({ hours: -11 });
    // When
    await catchUp().execute(fixture.userId);
    // Then
    expect(fixture.todoSeriesRepository.behindQueries).toEqual([
      {
        userId: UserId.reconstitute(fixture.userId),
        through: Temporal.PlainDate.from("2026-11-05"),
      },
    ]);
  });

  it("같은 사용자의 동시 요청은 한 번의 복귀를 함께 기다린다", async () => {
    // Given
    await seedStale("series-1");
    const service = catchUp();
    // When
    await Promise.all([service.execute(fixture.userId), service.execute(fixture.userId)]);
    // Then
    expect(fixture.todoSeriesRepository.behindQueries).toHaveLength(1);
    expect(fixture.records.size).toBe(91);
  });

  it("조회가 실패해도 요청으로 전파하지 않고 잠시 뒤 다시 시도한다", async () => {
    // Given
    fixture.todoSeriesRepository.failNextBehindQuery(new Error("연결 실패"));
    const service = catchUp();
    // When
    await expect(service.execute(fixture.userId)).resolves.toBeUndefined();
    await service.execute(fixture.userId);
    const queriesBeforeRetry = fixture.todoSeriesRepository.behindQueries.length;
    fixture.clock.advanceBy({ milliseconds: TODO_SERIES_CATCH_UP_BUDGET.RETRY_AFTER_MS + 1 });
    await service.execute(fixture.userId);
    // Then
    expect(queriesBeforeRetry).toBe(1);
    expect(fixture.todoSeriesRepository.behindQueries).toHaveLength(2);
    expect(fixture.logger.messages).toContainEqual(
      expect.objectContaining({
        event: TodoSeriesLogEvent.CATCH_UP_FAILED,
        errorType: "Error",
      }),
    );
  });

  it("규칙 하나가 실패해도 나머지를 채우고 실패한 규칙만 다음에 다시 시도한다", async () => {
    // Given
    await seedStale("series-1");
    await seedStale("series-2");
    const materialize = fixture.occurrenceMaterializer.execute.bind(fixture.occurrenceMaterializer);
    let remainingFailures = 1;
    fixture.occurrenceMaterializer.execute = async (...input) => {
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw new Error("카테고리 없음");
      }
      return materialize(...input);
    };
    const service = catchUp();
    // When
    await service.execute(fixture.userId);
    const filledBeforeRetry = fixture.records.size;
    fixture.clock.advanceBy({ milliseconds: TODO_SERIES_CATCH_UP_BUDGET.RETRY_AFTER_MS + 1 });
    await service.execute(fixture.userId);
    // Then
    expect(filledBeforeRetry).toBe(91);
    expect(fixture.records.size).toBe(182);
    expect(fixture.logger.messages).toContainEqual(
      expect.objectContaining({
        event: TodoSeriesLogEvent.CATCH_UP_FAILED,
        seriesId: expect.any(String),
      }),
    );
  });

  it("시간 상한을 넘으면 멈추고 남은 규칙은 다음 요청이 잇는다", async () => {
    // Given
    await seedStale("series-1");
    const service = catchUp({ deadlineMs: 0 });
    // When
    await service.execute(fixture.userId);
    // Then
    expect(fixture.records.size).toBe(0);
    expect(fixture.logger.messages).toContainEqual(expect.objectContaining({ timedOut: true }));
  });

  it("로그에 제목을 남기지 않는다", async () => {
    // Given
    await seedStale("series-1");
    // When
    await catchUp().execute(fixture.userId);
    // Then
    const calls = JSON.stringify(fixture.logger.messages);
    expect(calls).not.toContain("물 마시기");
  });
});
