import { sql } from "drizzle-orm";
import { omit } from "es-toolkit";
import { PgBoss } from "pg-boss";

import { TodoReminderSchedulerAdapter } from "#api/modules/notification/reminders/infrastructure/jobs/todo-reminder-scheduler.adapter";
import { TODO_REMINDER_QUEUE } from "#api/modules/notification/reminders/infrastructure/jobs/todo-reminder.queue";
import { ApplyOwnedTodoChangeUseCase } from "#api/modules/planning/todos/application/use-cases/apply-owned-todo-change.use-case";
import { ApplyTodoEventsUseCase } from "#api/modules/planning/todos/application/use-cases/apply-todo-events.use-case";
import { ResolveTodoTimezoneUseCase } from "#api/modules/planning/todos/application/use-cases/resolve-todo-timezone.use-case";
import { SetTodoCompletedUseCase } from "#api/modules/planning/todos/application/use-cases/set-todo-completed.use-case";
import { UpdateTodoScheduleUseCase } from "#api/modules/planning/todos/application/use-cases/update-todo-schedule.use-case";
import { UpdateTodoSchedulesUseCase } from "#api/modules/planning/todos/application/use-cases/update-todo-schedules.use-case";
import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import { ReminderSchedulerAdapter } from "#api/modules/planning/todos/infrastructure/adapters/todo-reminder-scheduler.adapter";
import { DrizzleTodoReadRepository } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-read.repository";
import { DrizzleTodoRepository } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo.repository";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import { todo, todoCategory, user as userTable } from "#api/platform/database/schema/index";
import { JobQueueRegistry } from "#api/platform/jobs/job-queue.registry";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import type {
  DomainEventPublisherPort,
  PublishedDomainEvent,
} from "#api/shared/application/ports/domain-event-publisher.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { DateClock } from "#test/doubles/platform/date-clock";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { wallClockInstant } from "#test/fixtures/platform/clock.fixture";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const SCHEMA = "pgboss";
const SEOUL = "Asia/Seoul";
// 리마인더가 아직 미래에 있도록 실제 시각보다 넉넉히 뒤 날짜를 쓴다
const FUTURE_DATE = "2099-03-10";

class SwitchablePublisher implements Pick<DomainEventPublisherPort, "publish"> {
  readonly published: PublishedDomainEvent[] = [];
  failsOnPublish = false;

  async publish(events: readonly PublishedDomainEvent[]): Promise<void> {
    if (this.failsOnPublish) {
      throw new Error("구독 payload 검증 실패");
    }
    this.published.push(...events);
  }
}

describe("할 일 리마인더를 같은 트랜잭션에서 예약·취소한다 (실제 PostgreSQL·pg-boss)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let boss: PgBoss;
  let jobQueue: PgBossJobQueueAdapter;
  let reminderAdapter: ReminderSchedulerAdapter;
  let publisher: SwitchablePublisher;
  let updateSchedule: UpdateTodoScheduleUseCase;
  let updateSchedules: UpdateTodoSchedulesUseCase;
  let setCompleted: SetTodoCompletedUseCase;
  let userId: string;
  let categoryId: number;
  let recording: string[] | null = null;

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) =>
        createTestClient(url, { max: 6 }, (statement) => {
          recording?.push(statement);
        }),
    });
    client = await database.start();
    const connectionString = database.getConnectionUri();
    const migrator = new PgBoss({ connectionString, schema: SCHEMA, migrate: true });
    await migrator.start();
    await migrator.stop({ graceful: true, timeout: 10_000, close: true });
    boss = new PgBoss({ connectionString, schema: SCHEMA, migrate: false, max: 3 });
    const { transactionHost, uow } = createDatabaseTransactionFixture(client);
    jobQueue = new PgBossJobQueueAdapter(
      boss,
      transactionHost,
      new JobQueueRegistry(),
      createJobQueueConfig(),
    );
    await jobQueue.start();
    reminderAdapter = new ReminderSchedulerAdapter(
      new TodoReminderSchedulerAdapter(
        jobQueue,
        new FixedClock(Temporal.Instant.from("2026-11-10T00:00:00Z")),
      ),
    );
    publisher = new SwitchablePublisher();
    const todoRepository = new DrizzleTodoRepository(transactionHost, new DateClock());
    const todoReadRepository = new DrizzleTodoReadRepository(transactionHost);
    const mutationLock = new PostgresMutationLockAdapter(transactionHost);
    const todoCache = { invalidateFriendTodos: async () => undefined };
    const applyTodoEvents = new ApplyTodoEventsUseCase({
      reminderScheduler: reminderAdapter,
      eventPublisher: publisher,
      clock: new FixedClock(Temporal.Instant.from("2026-11-10T00:00:00Z")),
    });
    updateSchedule = new UpdateTodoScheduleUseCase({
      timezoneResolver: new ResolveTodoTimezoneUseCase({
        ownerTimezone: { findStoredTimezone: async () => SEOUL },
      }),
      applyOwnedTodoChange: new ApplyOwnedTodoChangeUseCase({
        todoRepository,
        todoReadRepository,
        unitOfWork: uow,
        applyTodoEvents,
        mutationLock,
        clock: new FixedClock(Temporal.Instant.from("2026-11-10T00:00:00Z")),
        todoCache,
        logger: new SilentLogger(),
      }),
    });
    updateSchedules = new UpdateTodoSchedulesUseCase({
      todoRepository,
      unitOfWork: uow,
      applyTodoEvents,
      mutationLock,
      clock: new FixedClock(Temporal.Instant.from("2026-11-10T00:00:00Z")),
      timezoneResolver: new ResolveTodoTimezoneUseCase({
        ownerTimezone: { findStoredTimezone: async () => SEOUL },
      }),
      todoCache,
      logger: new SilentLogger(),
    });
    setCompleted = new SetTodoCompletedUseCase({
      clock: new FixedClock(Temporal.Instant.from("2026-11-10T00:00:00Z")),
      todoRepository,
      todoReadRepository,
      unitOfWork: uow,
      applyTodoEvents,
      mutationLock,
      todoCache,
      completionEffects: { execute: async () => undefined },
      logger: new SilentLogger(),
    });
  });

  beforeEach(async () => {
    await database.cleanup();
    await client.execute(
      sql.raw(`DELETE FROM ${SCHEMA}.job WHERE name = '${TODO_REMINDER_QUEUE.name}'`),
    );
    publisher.failsOnPublish = false;
    publisher.published.length = 0;
    const user = createUserRowFixture({
      id: createEntityId(),
      email: "reminder-tx@example.com",
      userTag: "REMTX001",
    });
    await client.insert(userTable).values(user);
    userId = user.id;
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
      .returning();
    categoryId = category?.id ?? 0;
  });

  afterAll(async () => {
    await jobQueue?.stop();
    await database?.stop();
  });

  async function seedTodo(scheduled: boolean) {
    const [row] = await client
      .insert(todo)
      .values({
        ...omit(createTodoRowFixture({ userId, categoryId }), ["id"]),
        startDate: Temporal.PlainDate.from(FUTURE_DATE),
        scheduledLocalTime: scheduled ? "10:00" : null,
        scheduledTime: scheduled ? wallClockInstant(FUTURE_DATE, "10:00", SEOUL) : null,
        isAllDay: !scheduled,
        completed: false,
      })
      .returning();
    return row?.id ?? 0;
  }

  async function queuedReminderKeys(todoId: number) {
    const keys: string[] = [];
    for (const label of ["10min", "60min"]) {
      const key = `reminder_${todoId}_${label}`;
      const jobs = await boss.findJobs(TODO_REMINDER_QUEUE.name, { key, queued: true });
      keys.push(...jobs.map(() => key));
    }
    return keys;
  }

  function moveTo1030(todoId: number) {
    return updateSchedule.execute({
      id: todoId,
      userId,
      schedule: {
        startDate: Temporal.PlainDate.from(FUTURE_DATE),
        endDate: null,
        scheduledTime: "10:30",
        isAllDay: false,
      },
      timezone: SEOUL,
    });
  }

  it("일정 변경이 커밋되면 리마인더 작업과 planning.todo.rescheduled가 함께 남는다", async () => {
    // Given
    const todoId = await seedTodo(false);

    // When
    await moveTo1030(todoId);

    // Then
    expect(await queuedReminderKeys(todoId)).toEqual([
      `reminder_${todoId}_10min`,
      `reminder_${todoId}_60min`,
    ]);
    expect(publisher.published.map((event) => event.eventName)).toEqual([
      "planning.todo.rescheduled",
    ]);
  });

  it("같은 트랜잭션의 뒤 단계가 실패하면 리마인더 작업도 롤백되어 남지 않는다", async () => {
    // Given
    const todoId = await seedTodo(false);
    publisher.failsOnPublish = true;

    // When
    const updating = moveTo1030(todoId);

    // Then
    await expect(updating).rejects.toThrow("구독 payload 검증 실패");
    expect(await queuedReminderKeys(todoId)).toEqual([]);
    const row = await client.query.todo.findFirst({ where: { id: todoId } });
    expect(row?.scheduledLocalTime).toBeNull();
  });

  it("완료가 롤백되면 리마인더 취소도 롤백되어 예약이 그대로 남는다", async () => {
    // Given
    const todoId = await seedTodo(true);
    await reminderAdapter.scheduleReminders([
      {
        todoId: TodoId.reconstitute(todoId),
        scheduledTime: wallClockInstant(FUTURE_DATE, "10:00", SEOUL),
        userId: UserId.reconstitute(userId),
        reminderMinutes: null,
      },
    ]);
    publisher.failsOnPublish = true;

    // When
    const completing = setCompleted.execute({
      id: todoId,
      userId,
      completed: true,
      timezone: SEOUL,
    });

    // Then
    await expect(completing).rejects.toThrow("구독 payload 검증 실패");
    expect(await queuedReminderKeys(todoId)).toHaveLength(2);
    const row = await client.query.todo.findFirst({ where: { id: todoId } });
    expect(row?.completed).toBe(false);
  });

  it("완료가 커밋되면 리마인더가 지워지고 planning.todo.completed가 나간다", async () => {
    // Given
    const todoId = await seedTodo(true);
    await reminderAdapter.scheduleReminders([
      {
        todoId: TodoId.reconstitute(todoId),
        scheduledTime: wallClockInstant(FUTURE_DATE, "10:00", SEOUL),
        userId: UserId.reconstitute(userId),
        reminderMinutes: null,
      },
    ]);

    // When
    await setCompleted.execute({ id: todoId, userId, completed: true, timezone: SEOUL });

    // Then
    expect(await queuedReminderKeys(todoId)).toEqual([]);
    expect(publisher.published.map((event) => event.eventName)).toEqual([
      "planning.todo.completed",
    ]);
    const row = await client.query.todo.findFirst({ where: { id: todoId } });
    expect(row?.completed).toBe(true);
  });

  describe("여러 할 일을 한 번에 옮길 때", () => {
    async function seedScheduledTodos(count: number): Promise<number[]> {
      const scheduledTime = wallClockInstant(FUTURE_DATE, "10:00", SEOUL);
      const rows = await client
        .insert(todo)
        .values(
          Array.from({ length: count }, () => ({
            ...omit(createTodoRowFixture({ userId, categoryId }), ["id"]),
            startDate: Temporal.PlainDate.from(FUTURE_DATE),
            scheduledLocalTime: "10:00",
            scheduledTime,
            isAllDay: false,
          })),
        )
        .returning({ id: todo.id });
      const todoIds = rows.map(({ id }) => id);
      await reminderAdapter.scheduleReminders(
        todoIds.map((todoId) => ({
          todoId: TodoId.reconstitute(todoId),
          scheduledTime,
          userId: UserId.reconstitute(userId),
          reminderMinutes: null,
        })),
      );
      return todoIds;
    }

    function moveTo(todoIds: readonly number[], scheduledTime: string) {
      return updateSchedules.execute({
        userId,
        changes: todoIds.map((todoId) => ({
          todoId,
          startDate: Temporal.PlainDate.from(FUTURE_DATE),
          endDate: null,
          scheduledTime,
        })),
        timezone: SEOUL,
      });
    }

    async function countStatements(work: () => Promise<unknown>): Promise<number> {
      const statements: string[] = [];
      recording = statements;
      try {
        await work();
        return statements.length;
      } finally {
        recording = null;
      }
    }

    // 대기 중인 알림이 울릴 순간을 이른 것부터
    async function reminderStarts(todoId: number): Promise<number[]> {
      const starts: number[] = [];
      for (const key of await queuedReminderKeys(todoId)) {
        const jobs = await boss.findJobs(TODO_REMINDER_QUEUE.name, { key, queued: true });
        starts.push(...jobs.map((job) => job.startAfter.getTime()));
      }
      return starts.toSorted((left, right) => left - right);
    }

    function expectedStarts(scheduledTime: string): number[] {
      const at = wallClockInstant(FUTURE_DATE, scheduledTime, SEOUL);
      return [60, 10].map((minutes) => at.subtract({ minutes }).epochMilliseconds);
    }

    it("옛 시각의 알림은 사라지고 할 일마다 새 시각의 알림만 남는다", async () => {
      // Given
      const todoIds = await seedScheduledTodos(3);

      // When
      const result = await moveTo(todoIds, "15:30");

      // Then
      expect(result).toEqual({ movedTodoIds: todoIds, skipped: [] });
      for (const todoId of todoIds) {
        expect(await reminderStarts(todoId)).toEqual(expectedStarts("15:30"));
      }
    });

    it("200개를 옮겨도 SQL 문장 수는 2개를 옮길 때와 같다", async () => {
      // Given
      const few = await seedScheduledTodos(2);
      const many = await seedScheduledTodos(200);

      // When
      const fewCount = await countStatements(() => moveTo(few, "15:30"));
      const manyCount = await countStatements(() => moveTo(many, "15:30"));

      // Then
      expect(manyCount).toBe(fewCount);
      expect(manyCount).toBeLessThanOrEqual(10);
      const rows = await client.query.todo.findMany({ where: { id: { in: many } } });
      expect(rows.every((row) => row.scheduledLocalTime === "15:30")).toBe(true);
    });

    it("뒤 단계가 실패하면 하나도 옮기지 않고 옛 알림이 그대로 남는다", async () => {
      // Given
      const todoIds = await seedScheduledTodos(3);
      publisher.failsOnPublish = true;

      // When
      const moving = moveTo(todoIds, "15:30");

      // Then
      await expect(moving).rejects.toThrow("구독 payload 검증 실패");
      const rows = await client.query.todo.findMany({ where: { id: { in: todoIds } } });
      expect(rows.map((row) => row.scheduledLocalTime)).toEqual(["10:00", "10:00", "10:00"]);
      for (const todoId of todoIds) {
        expect(await reminderStarts(todoId)).toEqual(expectedStarts("10:00"));
      }
    });

    it("겹치는 묶음과 하나 옮기기가 동시에 와도 교착 없이 끝나고 알림은 마지막 시각과 같다", async () => {
      // Given
      const todoIds = await seedScheduledTodos(4);
      const [first = 0] = todoIds;

      // When
      await Promise.all([
        moveTo(todoIds, "12:00"),
        moveTo(todoIds.toReversed(), "13:00"),
        moveTo1030(first),
        moveTo(todoIds, "14:00"),
      ]);

      // Then
      const rows = await client.query.todo.findMany({ where: { id: { in: todoIds } } });
      for (const row of rows) {
        expect(["10:30", "12:00", "13:00", "14:00"]).toContain(row.scheduledLocalTime);
        expect(await reminderStarts(row.id)).toEqual(expectedStarts(row.scheduledLocalTime ?? ""));
      }
    });
  });
});
