import { and, eq } from "drizzle-orm";
import { omit } from "es-toolkit";
import { PgBoss } from "pg-boss";

import { AttachTodoTargetsUseCase } from "#api/modules/notification/notifications/application/use-cases/attach-todo-targets.use-case";
import { PersistBatchNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/persist-batch-notification.use-case";
import { PublishNotificationBatchUseCase } from "#api/modules/notification/notifications/application/use-cases/publish-notification-batch.use-case";
import { PublishNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/publish-notification.use-case";
import { SendBatchNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-batch-notification.use-case";
import { SendNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-notification.use-case";
import { CachedNotificationHistoryAdapter } from "#api/modules/notification/notifications/infrastructure/adapters/cached-notification-history.adapter";
import { DrizzleNotificationTodoTargetReader } from "#api/modules/notification/notifications/infrastructure/persistence/drizzle-notification-todo-target.reader";
import { DrizzleNotificationReader } from "#api/modules/notification/notifications/infrastructure/persistence/drizzle-notification.reader";
import { DrizzleNotificationRepository } from "#api/modules/notification/notifications/infrastructure/persistence/drizzle-notification.repository";
import { DrizzlePushDispatchRepository } from "#api/modules/notification/push-dispatches/infrastructure/persistence/drizzle-push-dispatch.repository";
import { ReminderLogEvent } from "#api/modules/notification/reminders/application/reminders.log-events";
import { DispatchDueRemindersUseCase } from "#api/modules/notification/reminders/application/use-cases/dispatch-due-reminders.use-case";
import { RecordReminderLateSkipUseCase } from "#api/modules/notification/reminders/application/use-cases/record-reminder-late-skip.use-case";
import { RetryTimezoneReminderGroupUseCase } from "#api/modules/notification/reminders/application/use-cases/retry-timezone-reminder-group.use-case";
import { SendEveningReminderUseCase } from "#api/modules/notification/reminders/application/use-cases/send-evening-reminder.use-case";
import { SendMorningReminderUseCase } from "#api/modules/notification/reminders/application/use-cases/send-morning-reminder.use-case";
import {
  SweepTimezoneRemindersUseCase,
  TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
} from "#api/modules/notification/reminders/application/use-cases/sweep-timezone-reminders.use-case";
import type { TimezoneContext } from "#api/modules/notification/reminders/domain/local-clock.domain-service";
import {
  socialDigestJobKey,
  timezoneReminderRetryJobKey,
} from "#api/modules/notification/reminders/infrastructure/jobs/reminder-job-keys.constants";
import { TimezoneReminderQueueAdapter } from "#api/modules/notification/reminders/infrastructure/jobs/timezone-reminder-queue.adapter";
import { TimezoneReminderQueueProcessor } from "#api/modules/notification/reminders/infrastructure/jobs/timezone-reminder-queue.processor";
import {
  TIMEZONE_REMINDER_QUEUE,
  TIMEZONE_REMINDER_RETRY_QUEUE,
  TimezoneReminderJobName,
} from "#api/modules/notification/reminders/infrastructure/jobs/timezone-reminder.queue";
import { TodoReminderQueueProcessor } from "#api/modules/notification/reminders/infrastructure/jobs/todo-reminder-queue.processor";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { ClsExclusiveRunner } from "#api/platform/database/cls-exclusive-runner";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import {
  notification,
  pushDispatch,
  todo,
  todoCategory,
  user as userTable,
  userPreference,
} from "#api/platform/database/schema/index";
import { DrizzleSweepCursorAdapter } from "#api/platform/jobs/drizzle-sweep-cursor.adapter";
import { JobQueueRegistry } from "#api/platform/jobs/job-queue.registry";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import type {
  EnqueueOptions,
  JobQueuePort,
  QueueDefinition,
} from "#api/shared/application/ports/job-queue.port";
import { SweepCursorPort } from "#api/shared/application/ports/sweep-cursor.port";
import { RECIPIENT_PAGE_SIZE } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { InMemoryNotificationDeduplication } from "#test/doubles/notification/in-memory-notification-deduplication";
import { processTodoReminder } from "#test/doubles/notification/process-todo-reminder";
import { RecordingEveningReminderSender } from "#test/doubles/notification/recording-reminder-senders";
import { StubNotificationRecipientLocaleReader } from "#test/doubles/notification/stub-notification-recipient-locale.reader";
import { StubScheduledReminderReader } from "#test/doubles/notification/stub-scheduled-reminder.reader";
import { StubTodoSeriesOwnerDormancy } from "#test/doubles/notification/stub-todo-series-owner-dormancy";
import { DateClock } from "#test/doubles/platform/date-clock";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { RecordingApplicationLogger } from "#test/doubles/platform/recording-application-logger";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createEveningReminderUserFixture } from "#test/fixtures/notification/reminder-recipient.fixture";
import { createSocialDigestEnqueueRequestFixture } from "#test/fixtures/notification/social-digest.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";
import { createSchedulerReaders } from "#test/integration/helpers/scheduler-readers";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { suppressLogger } from "#test/setup/suppress-logger";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const translator = await createTestMessageTranslator();

const SEOUL = "Asia/Seoul";
/** 서울 2026-11-10 07:56. 무료 아침 리마인더는 08:00에 울린다 */
const BEFORE_MORNING = Temporal.Instant.from("2026-11-09T22:56:00Z");
/** 어제 낮에 앱을 쓴 사람. 할 일이 없어도 아침 알림을 받는 1일째다 */
const USED_YESTERDAY = {
  createdAt: Temporal.Instant.from("2026-01-01T00:00:00Z"),
  lastActiveAt: Temporal.Instant.from("2026-11-09T03:00:00Z"),
};

// 한 번만 커서 기록을 실패시켜 "분을 처리한 뒤 커서를 쓰기 전에 멈춘" worker를 흉내 낸다
class InterruptibleSweepCursor extends SweepCursorPort {
  readonly #inner: SweepCursorPort;
  failNextMark = false;

  constructor(inner: SweepCursorPort) {
    super();
    this.#inner = inner;
  }

  findLastCompletedAt(key: string): Promise<Temporal.Instant | null> {
    return this.#inner.findLastCompletedAt(key);
  }

  async markCompleted(key: string, at: Temporal.Instant): Promise<void> {
    if (this.failNextMark) {
      this.failNextMark = false;
      throw new Error("worker stopped before cursor write");
    }
    await this.#inner.markCompleted(key, at);
  }
}

class InterruptibleJobQueue extends PgBossJobQueueAdapter {
  failNextEnqueue = false;

  override async enqueue<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    payload: TPayload,
    options?: EnqueueOptions,
  ): Promise<string | null> {
    const id = await super.enqueue(queue, payload, options);
    if (this.failNextEnqueue) {
      this.failNextEnqueue = false;
      throw new Error("작업 등록 직후 중단");
    }
    return id;
  }
}

const idleStrategy = { execute: async () => ({ sent: 0 }) };

describe("리마인더 sweep 따라잡기 (실제 PostgreSQL)", () => {
  const database = new TestDatabase();
  let client: TestDatabaseClient;
  let transaction: ReturnType<typeof createDatabaseTransactionFixture>;
  let reader: ReturnType<typeof createSchedulerReaders>;
  let publisher: PublishNotificationUseCase;
  let batchPublisher: PublishNotificationBatchUseCase;
  let userId: string;
  let publishedBatchSizes: number[];

  beforeAll(async () => {
    client = await database.start();
    transaction = createDatabaseTransactionFixture(client);
    const { transactionHost, uow } = transaction;
    reader = createSchedulerReaders({
      transactionHost: transactionHost,
      cache: new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
      clock: new DateClock(),
    });
    const attachTodoTargets = new AttachTodoTargetsUseCase({
      todoTargetReader: new DrizzleNotificationTodoTargetReader(transactionHost),
    });
    publisher = new PublishNotificationUseCase({
      sendNotification: new SendNotificationUseCase({
        notificationRepository: new DrizzleNotificationRepository(transactionHost),
        pushDispatchRepository: new DrizzlePushDispatchRepository(transactionHost),
        clock: new DateClock(),
        cache: { invalidateUnreadCounts: async () => undefined },
        unitOfWork: uow,
        afterCommit: { register: () => undefined },
        afterCommitPublisher: { execute: () => undefined },
        logger: new SilentLogger(),
      }),
      attachTodoTargets,
    });
    batchPublisher = new PublishNotificationBatchUseCase({
      sendBatchNotification: new SendBatchNotificationUseCase({
        persistBatchNotificationUseCase: new PersistBatchNotificationUseCase({
          notificationRepository: new DrizzleNotificationRepository(transactionHost),
          pushDispatchRepository: new DrizzlePushDispatchRepository(transactionHost),
          clock: new DateClock(),
          unitOfWork: uow,
          afterCommitPublisher: { execute: () => undefined },
        }),
        finalizeBatchNotificationUseCase: { execute: async () => ({ count: 0 }) },
        unitOfWork: uow,
        afterCommitTasks: { register: () => undefined },
      }),
      attachTodoTargets,
    });
  });

  beforeEach(async () => {
    suppressLogger();
    publishedBatchSizes = [];
    await database.cleanup();
    const user = createUserRowFixture({
      id: createEntityId(),
      email: "catch-up@example.com",
      userTag: "CATCHUP1",
      ...USED_YESTERDAY,
    });
    await client.insert(userTable).values(user);
    await client.insert(userPreference).values({ userId: user.id, timezone: SEOUL });
    userId = user.id;
  });

  afterAll(async () => {
    await database.stop();
  });

  function createJobQueue() {
    const boss = new PgBoss({
      connectionString: database.getConnectionUri(),
      schema: "pgboss",
      migrate: true,
      createSchema: true,
      // 고정한 발송 시각이 DB 시계보다 과거여도 지연 작업을 보관 기한으로 지우지 않는다.
      supervise: false,
      schedule: false,
      max: 2,
    });
    const jobQueue = new InterruptibleJobQueue(
      boss,
      transaction.transactionHost,
      new JobQueueRegistry(),
      createJobQueueConfig(),
    );
    return { boss, jobQueue };
  }

  function createWorker(
    now: Temporal.Instant,
    {
      beforeMorning,
      jobQueue = new InMemoryJobQueue(),
      eveningReminder = idleStrategy,
    }: {
      readonly beforeMorning?: () => Promise<void>;
      readonly jobQueue?: JobQueuePort;
      readonly eveningReminder?: Pick<SendEveningReminderUseCase, "execute">;
    } = {},
  ) {
    const clock = new FixedClock(now);
    const cursor = new InterruptibleSweepCursor(
      new DrizzleSweepCursorAdapter(transaction.transactionHost),
    );
    const logger = new SilentLogger();
    const sweptMinutes: string[] = [];
    const morningReminder = new SendMorningReminderUseCase({
      translator,
      reader: reader.scheduledReminder,
      notificationPublisher: {
        execute: async (items) => {
          publishedBatchSizes.push(items.length);
          return batchPublisher.execute(items);
        },
      },
      // worker마다 빈 캐시로 시작해 재시작 직후처럼 저장된 알림 행으로 하루 한 번을 판단하게 한다
      notificationHistoryReader: new CachedNotificationHistoryAdapter({
        notificationDeduplication: new InMemoryNotificationDeduplication(),
        databaseReader: new DrizzleNotificationReader(transaction.transactionHost),
        logger: new SilentLogger(),
      }),
      clock,
      logger: new SilentLogger(),
    });
    const enqueuer = new TimezoneReminderQueueAdapter(jobQueue, clock);
    const dueReminders = new DispatchDueRemindersUseCase({
      enqueuer,
      morningReminder: {
        execute: async (context: TimezoneContext) => {
          sweptMinutes.push(`${context.localHour}:${String(context.localMinute).padStart(2, "0")}`);
          await beforeMorning?.();
          return morningReminder.execute(context);
        },
      },
      eveningReminder,
      weeklyReport: idleStrategy,
      monthlyReport: idleStrategy,
      weeklyAchievement: idleStrategy,
      winback: idleStrategy,
      nudgeSuggest: idleStrategy,
      lunchNudge: idleStrategy,
      streakAtRisk: idleStrategy,
      onboarding: idleStrategy,
      weatherMorning: idleStrategy,
      weatherEvening: idleStrategy,
    });
    const exclusiveRunner = new ClsExclusiveRunner(
      transaction.transactionHost,
      new PostgresMutationLockAdapter(transaction.transactionHost),
    );
    const retry = new RetryTimezoneReminderGroupUseCase({
      dueReminders,
      exclusiveRunner,
      clock,
      logger,
    });
    const sweep = new SweepTimezoneRemindersUseCase({
      preferenceReader: reader.schedulerPreference,
      dueReminders,
      enqueuer,
      unitOfWork: transaction.uow,
      sweepCursor: cursor,
      exclusiveRunner,
      clock,
      logger,
      alert: { raise: () => undefined },
    });
    return { clock, cursor, logger, sweptMinutes, sweep, retry };
  }

  async function morningReminders() {
    return client
      .select({ notificationDate: notification.notificationDate })
      .from(notification)
      .where(and(eq(notification.userId, userId), eq(notification.type, "MORNING_REMINDER")));
  }

  describe("worker 정지 → 시각 경과 → 재시작", () => {
    it("멈춘 사이의 분을 순서대로 한 번씩 처리해 놓친 아침 리마인더를 한 번 보낸다", async () => {
      // Given
      // 07:56에 돌고 worker가 멈춘다
      const worker = createWorker(BEFORE_MORNING);
      await worker.sweep.execute();
      expect(worker.sweptMinutes).toEqual(["7:56"]);

      // When
      // 08:01에 다시 시작한다
      worker.clock.advanceBy({ minutes: 5 });
      await worker.sweep.execute();

      // Then
      expect(worker.sweptMinutes).toEqual(["7:56", "7:57", "7:58", "7:59", "8:00", "8:01"]);
      expect(await morningReminders()).toEqual([
        { notificationDate: Temporal.PlainDate.from("2026-11-10") },
      ]);
      expect(await worker.cursor.findLastCompletedAt(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY)).toEqual(
        BEFORE_MORNING.add({ minutes: 5 }),
      );
    });

    it("같은 시각에 다시 돌면 새로 처리하는 분이 없어 다시 보내지 않는다", async () => {
      // Given
      const worker = createWorker(BEFORE_MORNING);
      await worker.sweep.execute();
      worker.clock.advanceBy({ minutes: 5 });
      await worker.sweep.execute();

      // When
      await worker.sweep.execute();

      // Then
      expect(worker.sweptMinutes).toEqual(["7:56", "7:57", "7:58", "7:59", "8:00", "8:01"]);
      expect(await morningReminders()).toHaveLength(1);
    });

    it("커서를 쓰기 전에 멈춰 같은 분을 두 번 처리해도 아침 리마인더는 하나다", async () => {
      // Given
      // 07:59까지 끝냈고, 08:00을 보낸 뒤 커서를 쓰기 전에 멈춘다
      const worker = createWorker(BEFORE_MORNING.add({ minutes: 3 }));
      await worker.sweep.execute();
      worker.clock.advanceBy({ minutes: 1 });
      worker.cursor.failNextMark = true;
      await expect(worker.sweep.execute()).rejects.toThrow("worker stopped before cursor write");

      // When
      // 재시작한 worker가 08:00부터 다시 처리한다
      worker.clock.advanceBy({ minutes: 1 });
      await worker.sweep.execute();

      // Then
      expect(worker.sweptMinutes).toEqual(["7:59", "8:00", "8:00", "8:01"]);
      expect(await morningReminders()).toHaveLength(1);
    });

    it("아침 발송 전에 실패한 묶음은 커서가 지난 뒤에도 원래 시각으로 알림을 보낸다", async () => {
      // Given
      const jobQueue = new InMemoryJobQueue();
      const minute = BEFORE_MORNING.add({ minutes: 4 });
      const unavailable = async () => {
        throw new Error("대상 조회 실패");
      };
      const worker = createWorker(minute, { beforeMorning: unavailable, jobQueue });
      await worker.sweep.execute();
      const beforeRetry = await morningReminders();
      const restarted = createWorker(minute.add({ minutes: 2 }));
      const idle = { execute: async () => undefined };
      const processor = new TimezoneReminderQueueProcessor(
        restarted.sweep,
        idle,
        idle,
        restarted.retry,
        jobQueue,
      );
      await processor.onModuleInit();

      // When
      await jobQueue.drain(TIMEZONE_REMINDER_RETRY_QUEUE);

      // Then
      expect(beforeRetry).toEqual([]);
      expect(restarted.sweptMinutes).toEqual(["8:00"]);
      expect(await morningReminders()).toEqual([
        { notificationDate: Temporal.PlainDate.from("2026-11-10") },
      ]);
      const completedAt = await restarted.cursor.findLastCompletedAt(
        TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
      );
      expect(completedAt).toEqual(minute);
    });

    it("재시도와 커서는 함께 커밋되고, 일부만 보낸 묶음을 재시도해도 아침 알림은 하나다", async () => {
      // Given
      const { boss, jobQueue } = createJobQueue();
      const minute = BEFORE_MORNING.add({ minutes: 4 });
      const queue = TIMEZONE_REMINDER_RETRY_QUEUE;
      const key = timezoneReminderRetryJobKey({ minute, timezones: [SEOUL] });
      await jobQueue.start();
      try {
        const eveningReminder = new RecordingEveningReminderSender();
        eveningReminder.failWith = new Error("아침 알림 저장 뒤 다음 전략 실패");
        const worker = createWorker(minute, { jobQueue, eveningReminder });
        worker.cursor.failNextMark = true;

        // When
        await expect(worker.sweep.execute()).rejects.toThrow();
        const rolledBack = await boss.findJobs(queue.name, { key, queued: true });
        const cursorBeforeRetry = await worker.cursor.findLastCompletedAt(
          TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
        );
        await worker.sweep.execute();
        const pending = await boss.findJobs(queue.name, { key, queued: true });
        const sentBeforeRetry = await morningReminders();
        const restarted = createWorker(minute.add({ minutes: 2 }));
        for (const job of pending) {
          const data = queue.payloadSchema.parse(job.data);
          await restarted.retry.execute({
            minute: Temporal.Instant.from(data.minute),
            timezones: data.timezones,
          });
        }

        // Then
        expect(rolledBack).toEqual([]);
        expect(cursorBeforeRetry).toBeNull();
        expect(pending).toHaveLength(1);
        expect(sentBeforeRetry).toHaveLength(1);
        expect(await worker.cursor.findLastCompletedAt(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY)).toEqual(
          minute,
        );
        expect(restarted.sweptMinutes).toEqual(["8:00"]);
        expect(publishedBatchSizes).toEqual([1]);
        expect(await morningReminders()).toHaveLength(1);
      } finally {
        try {
          await jobQueue.cancel(queue, [key]);
        } finally {
          await jobQueue.stop();
        }
      }
    });

    it("요약 예약 실패로 저녁 알림까지 롤백한 뒤 같은 분을 재시도하면 각각 한 건 남긴다", async () => {
      // Given
      const minute = Temporal.Instant.from("2026-11-10T10:00:00Z");
      const { boss, jobQueue } = createJobQueue();
      const retryKey = timezoneReminderRetryJobKey({ minute, timezones: [SEOUL] });
      const digestKey = socialDigestJobKey(
        createSocialDigestEnqueueRequestFixture({
          recipientUserIds: [UserId.reconstitute(userId)],
        }),
      );
      const recipients = new StubScheduledReminderReader();
      recipients.freeEveningUsers = [
        createEveningReminderUserFixture({ id: userId, ...USED_YESTERDAY }),
      ];
      const eveningReminder = new SendEveningReminderUseCase({
        translator,
        reader: recipients,
        notificationHistoryReader: new DrizzleNotificationReader(transaction.transactionHost),
        notificationPublisher: batchPublisher,
        unitOfWork: transaction.uow,
        clock: new FixedClock(minute),
        logger: new SilentLogger(),
      });
      const worker = createWorker(minute, { jobQueue, eveningReminder });
      const readState = async () => ({
        notifications: await client
          .select({ id: notification.id, userId: notification.userId, type: notification.type })
          .from(notification),
        dispatches: await client.$count(pushDispatch),
        digests: (
          await boss.findJobs(TIMEZONE_REMINDER_QUEUE.name, { key: digestKey, queued: true })
        ).map(({ data }) => data),
      });
      await jobQueue.start();
      try {
        jobQueue.failNextEnqueue = true;

        // When
        await worker.sweep.execute();
        const rolledBack = await readState();
        const pending = await boss.findJobs(TIMEZONE_REMINDER_RETRY_QUEUE.name, {
          key: retryKey,
          queued: true,
        });
        const retry = TIMEZONE_REMINDER_RETRY_QUEUE.payloadSchema.parse(pending[0]?.data);
        const group = { minute: Temporal.Instant.from(retry.minute), timezones: retry.timezones };
        await worker.retry.execute(group);
        const recovered = await readState();
        await worker.retry.execute(group);

        // Then
        expect(rolledBack).toEqual({ notifications: [], dispatches: 0, digests: [] });
        expect(pending).toHaveLength(1);
        expect(recovered).toEqual({
          notifications: [{ id: expect.any(Number), userId, type: "EVENING_REMINDER" }],
          dispatches: 1,
          digests: [
            {
              name: TimezoneReminderJobName.SOCIAL_DIGEST,
              data: { timezone: SEOUL, recipientUserIds: [userId] },
            },
          ],
        });
        expect(await readState()).toEqual(recovered);
      } finally {
        try {
          await jobQueue.cancel(TIMEZONE_REMINDER_QUEUE, [digestKey]);
          await jobQueue.cancel(TIMEZONE_REMINDER_RETRY_QUEUE, [retryKey]);
        } finally {
          await jobQueue.stop();
        }
      }
    });

    it("15분 넘게 멈추면 마지막 15분만 처리하고 버린 분 수를 사유와 함께 남긴다", async () => {
      // Given
      // 07:40에 돌고 40분 동안 멈춘다. 08:00은 버리는 구간에 있다
      const worker = createWorker(BEFORE_MORNING.subtract({ minutes: 16 }));
      await worker.sweep.execute();

      // When
      worker.clock.advanceBy({ minutes: 40 });
      await worker.sweep.execute();

      // Then
      const caughtUp = worker.sweptMinutes.slice(1);
      expect(caughtUp).toEqual(
        Array.from({ length: 15 }, (_, index) => `8:${String(6 + index).padStart(2, "0")}`),
      );
      expect(worker.logger.messages).toContainEqual({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_MINUTES_SKIPPED,
        reason: "late-over-15m",
        skippedMinutes: 25,
      });
      expect(await morningReminders()).toEqual([]);
    });

    it("배포가 겹쳐 두 sweep이 함께 돌면 하나만 분을 처리하고 다른 하나는 건너뛴다", async () => {
      // Given
      // 블루가 08:00 아침 리마인더를 처리하는 중에 그린이 같은 분을 돈다
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const blue = createWorker(BEFORE_MORNING.add({ minutes: 4 }), {
        beforeMorning: async () => {
          entered.resolve();
          await release.promise;
        },
      });
      const green = createWorker(BEFORE_MORNING.add({ minutes: 4 }));
      const blueSweep = blue.sweep.execute();
      await entered.promise;

      // When
      await green.sweep.execute();
      release.resolve();
      await blueSweep;

      // Then
      expect(green.sweptMinutes).toEqual([]);
      expect(green.logger.messages).toContainEqual({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_SKIPPED,
        reason: "sweep-in-progress",
      });
      expect(blue.sweptMinutes).toEqual(["8:00"]);
      expect(await morningReminders()).toHaveLength(1);
    });

    it("대상이 한 묶음보다 많으면 나눠 보내고 재시작한 worker가 같은 분을 다시 돌아도 사람마다 하나다", async () => {
      // Given
      // 묶음 두 개를 채우고 한 명이 남는다(beforeEach의 한 명 포함)
      const others = Array.from({ length: RECIPIENT_PAGE_SIZE * 2 }, (_, index) =>
        createUserRowFixture({
          id: createEntityId(),
          email: `catch-up-${index}@example.com`,
          userTag: `P${String(index).padStart(7, "0")}`,
          ...USED_YESTERDAY,
        }),
      );
      await client.insert(userTable).values(others);
      await client
        .insert(userPreference)
        .values(others.map(({ id }) => ({ userId: id, timezone: SEOUL })));
      const eightOClock = BEFORE_MORNING.add({ minutes: 4 });
      const stopped = createWorker(eightOClock);
      stopped.cursor.failNextMark = true;

      // When
      await expect(stopped.sweep.execute()).rejects.toThrow("worker stopped before cursor write");
      const firstRunBatchSizes = [...publishedBatchSizes];
      await createWorker(eightOClock).sweep.execute();

      // Then
      expect(firstRunBatchSizes).toEqual([RECIPIENT_PAGE_SIZE, RECIPIENT_PAGE_SIZE, 1]);
      const recipients = await client
        .select({ userId: notification.userId })
        .from(notification)
        .where(eq(notification.type, "MORNING_REMINDER"));
      expect(recipients.map((row) => row.userId).toSorted()).toEqual(
        [userId, ...others.map(({ id }) => id)].toSorted(),
      );
    });

    describe("할 일 리마인더 작업", () => {
      async function seedTodo(scheduledAt: Temporal.Instant): Promise<number> {
        const [category] = await client
          .insert(todoCategory)
          .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
          .returning();
        const [row] = await client
          .insert(todo)
          .values({
            ...omit(createTodoRowFixture({ userId, categoryId: category?.id ?? 0 }), ["id"]),
            startDate: Temporal.PlainDate.from("2026-11-10"),
            scheduledLocalTime: "09:00",
            scheduledTime: scheduledAt,
            isAllDay: false,
            completed: false,
          })
          .returning();
        return row?.id ?? 0;
      }

      function createProcessor(now: Temporal.Instant, logger = new RecordingApplicationLogger()) {
        return new TodoReminderQueueProcessor(
          reader.todoReminder,
          new StubTodoSeriesOwnerDormancy(),
          publisher,
          batchPublisher,
          new StubNotificationRecipientLocaleReader(),
          new InMemoryJobQueue(),
          new FixedClock(now),
          new RecordReminderLateSkipUseCase({
            logger,
            alert: { raise: () => undefined },
          }),
          translator,
        );
      }

      async function todoReminders(todoId: number) {
        return client.select().from(notification).where(eq(notification.todoId, todoId));
      }

      // 서울 09:00 할 일의 60분 단계는 08:00(UTC 23:00)에 울려야 했다
      const NINE_AM = Temporal.Instant.from("2026-11-10T00:00:00Z");
      const job = (todoId: number) =>
        ({
          name: "send-reminder",
          data: { todoId, userId, stageLabel: "60min" },
        }) as const;

      it("울려야 했던 시각보다 15분 넘게 늦게 꺼낸 작업은 보내지 않고 사유를 남긴다", async () => {
        // Given
        // 배포로 16분 늦게 꺼냈다
        const todoId = await seedTodo(NINE_AM);
        const logs = new RecordingApplicationLogger();

        // When
        await processTodoReminder(
          createProcessor(NINE_AM.subtract({ minutes: 44 }), logs),
          job(todoId),
        );

        // Then
        expect(await todoReminders(todoId)).toEqual([]);
        expect(logs.messagesAt("warn")).toContainEqual(
          expect.objectContaining({
            event: ReminderLogEvent.TODO_REMINDER_LATE_SKIPPED,
            reason: "late-over-15m",
            lateMinutes: 16,
          }),
        );
      });

      it("15분 안으로 늦은 작업은 보내고 같은 작업을 다시 처리해도 알림은 하나다", async () => {
        // Given
        // 10분 늦게 꺼냈다
        const todoId = await seedTodo(NINE_AM);
        const processor = createProcessor(NINE_AM.subtract({ minutes: 50 }));

        // When
        await processTodoReminder(processor, job(todoId));
        await processTodoReminder(processor, job(todoId));

        // Then
        expect(await todoReminders(todoId)).toHaveLength(1);
      });
    });
  });
});
