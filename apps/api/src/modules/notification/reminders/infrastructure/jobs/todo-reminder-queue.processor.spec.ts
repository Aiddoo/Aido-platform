import { vi } from "vitest";

import type { InboxNotificationReadModel } from "#api/modules/notification/notifications/application/read-models/inbox-notification.read-model";
import {
  RecordReminderLateSkipUseCase,
  REMINDER_LATE_SKIP_THRESHOLD,
  REMINDER_LATE_SKIP_WINDOW_MS,
} from "#api/modules/notification/reminders/application/use-cases/record-reminder-late-skip.use-case";
import type { CreateNotificationData } from "#api/modules/notification/shared/domain/notification-draft.constants";
import type { JobEnvelope } from "#api/shared/application/ports/job-queue.port";
import { toIsoString } from "#api/shared/domain/time/instant";
import { processTodoReminder } from "#test/doubles/notification/process-todo-reminder";
import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationRecipientLocaleReader } from "#test/doubles/notification/stub-notification-recipient-locale.reader";
import { StubTodoReminderReader } from "#test/doubles/notification/stub-todo-reminder.reader";
import { StubTodoSeriesOwnerDormancy } from "#test/doubles/notification/stub-todo-series-owner-dormancy";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { recordNestLogs } from "#test/setup/record-nest-logs";

import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { ActiveTodoReadModel } from "../../application/read-models/scheduler.read-model.js";
import { ReminderAlerts } from "../../application/reminders.alerts.js";
import { ReminderLogEvent } from "../../application/reminders.log-events.js";
import { ReminderJobLogEvent } from "./reminder-job.log-events.js";
import { TodoReminderQueueProcessor } from "./todo-reminder-queue.processor.js";
import {
  type ReminderJobData,
  type TodoReminderRuntimeJob,
  TODO_REMINDER_JOB_NAME,
  TODO_REMINDER_QUEUE,
  TODO_REMINDER_SNOOZE_JOB_NAME,
  TODO_SERIES_PAUSED_JOB_NAME,
} from "./todo-reminder.queue.js";

const translator = await createTestMessageTranslator();

const USER_ID = "user-1";
const TODO_TITLE = "Test Todo";
// 60분 단계가 막 울릴 시각: 할 일은 한 시간 뒤다
const NOW = Temporal.Instant.from("2026-11-05T00:00:00Z");

const activeTodo = (overrides: Partial<ActiveTodoReadModel> = {}): ActiveTodoReadModel => ({
  id: 1,
  title: TODO_TITLE,
  seriesId: null,
  startDate: "2026-11-05",
  scheduledLocalTime: "10:00",
  scheduledAt: NOW.add({ minutes: 60 }),
  reminderMinutes: null,
  ...overrides,
});

// 묶음 발행이 막히면 한 건씩 다시 보내는데, 정해 둔 할 일만 그때도 실패한다
class BatchFailingPublisher extends RecordingNotificationPublisher {
  readonly failingTodoIds = new Set<number>();

  override async publishBatch(): Promise<{ count: number }> {
    throw new Error("batch insert failed");
  }

  override async publishSingle(
    data: CreateNotificationData,
  ): Promise<InboxNotificationReadModel | null> {
    if (data.todoId != null && this.failingTodoIds.has(data.todoId)) {
      throw new Error(`todo ${data.todoId} failed`);
    }
    return super.publishSingle(data);
  }
}

// 이미 울린 회차는 유니크 인덱스가 막아 묶음 발행이 세지 않는다
class AlreadyNotifiedPublisher extends RecordingNotificationPublisher {
  override async publishBatch(items: CreateNotificationData[]): Promise<{ count: number }> {
    await super.publishBatch(items);
    return { count: 0 };
  }
}

const envelope = (
  id: string,
  data: TodoReminderRuntimeJob,
  signal = new AbortController().signal,
): JobEnvelope<TodoReminderRuntimeJob> => ({
  id,
  name: TODO_REMINDER_QUEUE.name,
  data,
  attempt: 1,
  signal,
});

const makeJob = (data: Partial<ReminderJobData> = {}): TodoReminderRuntimeJob => ({
  name: TODO_REMINDER_JOB_NAME,
  data: {
    todoId: data.todoId ?? 1,
    userId: data.userId ?? USER_ID,
    scheduledAtMs: data.scheduledAtMs,
    stageLabel: data.stageLabel ?? "60min",
  },
});

describe("TodoReminderQueueProcessor — 할 일 리마인더 프로세서", () => {
  let reader: StubTodoReminderReader;
  let seriesOwnerDormancy: StubTodoSeriesOwnerDormancy;
  let publisher: RecordingNotificationPublisher;
  let localeReader: StubNotificationRecipientLocaleReader;
  let jobQueue: InMemoryJobQueue;
  let clock: FixedClock;
  let alert: RecordingOperationalAlert;
  let processor: TodoReminderQueueProcessor;
  let logs: ReturnType<typeof recordNestLogs>;

  beforeEach(() => {
    reader = new StubTodoReminderReader();
    seriesOwnerDormancy = new StubTodoSeriesOwnerDormancy();
    publisher = new RecordingNotificationPublisher();
    localeReader = new StubNotificationRecipientLocaleReader();
    jobQueue = new InMemoryJobQueue();
    clock = new FixedClock(NOW);
    alert = new RecordingOperationalAlert();
    logs = recordNestLogs();
    processor = new TodoReminderQueueProcessor(
      reader,
      seriesOwnerDormancy,
      publisher.single,
      publisher.batch,
      localeReader,
      jobQueue,
      clock,
      new RecordReminderLateSkipUseCase({ logger: logs, alert }),
      translator,
    );
    reader.todos.set(1, activeTodo());
  });

  describe("반복 회차와 휴면", () => {
    it("소유자가 휴면이면 보내지 않고 내용 없이 로그 키로 남긴다", async () => {
      // Given
      reader.todos.set(
        1,
        activeTodo({ seriesId: "series-1", scheduledAt: NOW.add({ minutes: 10 }) }),
      );
      seriesOwnerDormancy.dormantSince = "2026-08-01";
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "10min" }));
      // Then
      expect(seriesOwnerDormancy.askedUserIds).toEqual([USER_ID]);
      expect(publisher.published).toEqual([]);
      expect(logs.messagesAt("log")).toEqual([
        {
          event: ReminderJobLogEvent.TODO_REMINDER_DORMANT_OWNER_SKIPPED,
          todoId: 1,
          userId: USER_ID,
          stage: "10min",
        },
      ]);
      expect(logs.text).not.toContain(TODO_TITLE);
    });

    it("휴면 기간마다 같은 key로 안내 작업을 하나만 등록한다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ seriesId: "series-1" }));
      seriesOwnerDormancy.dormantSince = "2026-08-01";
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "60min" }));
      clock.advanceBy({ minutes: 50 });
      await processTodoReminder(processor, makeJob({ stageLabel: "10min" }));
      // Then
      expect(jobQueue.jobsIn(TODO_REMINDER_QUEUE)).toEqual([
        {
          queue: TODO_REMINDER_QUEUE.name,
          payload: { name: TODO_SERIES_PAUSED_JOB_NAME, data: { todoId: 1, userId: USER_ID } },
          options: { idempotencyKey: `series-paused_${USER_ID}_2026-08-01` },
        },
      ]);
    });

    it.each([
      { locale: "ko", title: "반복 할 일 알림을 잠시 쉴게요", body: "앱을 열면 다시 알려드려요" },
      {
        locale: "en",
        title: "We’ve paused your repeating reminders",
        body: "Open Aido and they’ll pick back up",
      },
    ] as const)(
      "안내 작업은 $locale 문구를 리마인더와 같은 동의로 보낸다",
      async ({ locale, title, body }) => {
        // Given
        localeReader.locale = locale;
        // When
        await processTodoReminder(processor, {
          name: TODO_SERIES_PAUSED_JOB_NAME,
          data: { todoId: 7, userId: USER_ID },
        });
        // Then
        expect(publisher.published).toEqual([
          {
            mode: "single",
            data: expect.objectContaining({
              userId: USER_ID,
              type: "TODO_REMINDER",
              purpose: "SCHEDULED_SERVICE",
              campaignKey: SCHEDULER_CAMPAIGN_KEY.TODO_SERIES_PAUSED,
              todoId: 7,
              title,
              body,
              metadata: { stage: "series-paused" },
            }),
          },
        ]);
      },
    );

    it("소유자가 활동 중이면 반복 회차도 그대로 보낸다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ seriesId: "series-1" }));
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(publisher.published).toHaveLength(1);
    });

    it("단일 할 일은 휴면을 묻지 않고 그대로 보낸다", async () => {
      // Given
      seriesOwnerDormancy.dormantSince = "2026-08-01";
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(seriesOwnerDormancy.askedUserIds).toEqual([]);
      expect(publisher.published).toHaveLength(1);
    });
  });

  describe("정상 처리", () => {
    it("유효한 투두에 대해 알림을 발송한다", async () => {
      // When
      await processTodoReminder(processor, makeJob({ todoId: 1, stageLabel: "60min" }));
      // Then
      expect(publisher.published).toEqual([
        {
          mode: "batch",
          data: expect.objectContaining({
            userId: USER_ID,
            type: "TODO_REMINDER",
            campaignKey: SCHEDULER_CAMPAIGN_KEY.TODO_REMINDER,
            variantId: "todo_reminder_v5.60min.default",
            todoId: 1,
            metadata: { stage: "60min", startsAt: toIsoString(NOW.add({ minutes: 60 })) },
          }),
        },
      ]);
    });

    it("묶음 발행은 알림만 함께 넣고 발송은 단건 경로(설정이 없으면 기본 설정)로 둔다", async () => {
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(publisher.batchOptions).toEqual([{ deliveryMode: "SINGLE" }]);
    });

    it("10min 단계 알림을 발송한다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ scheduledAt: NOW.add({ minutes: 10 }) }));
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "10min" }));
      // Then
      expect(publisher.published[0]?.data).toMatchObject({ metadata: { stage: "10min" } });
    });

    it("스케줄링 이후 제목이 변경된 경우 DB의 최신 제목으로 알림을 발송한다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ title: "밥먹고 약먹기" }));
      // When
      await processTodoReminder(processor, makeJob({ todoId: 1, stageLabel: "60min" }));
      // Then
      expect(publisher.published[0]?.data.title).toBe("밥먹고 약먹기");
    });
  });

  describe("늦은 리마인더", () => {
    it("울려야 했던 시각보다 15분을 넘게 늦으면 보내지 않고 사유를 남긴다", async () => {
      // Given
      // 60분 단계가 16분 전에 울렸어야 했다(배포로 worker가 멈춘 사이)
      reader.todos.set(1, activeTodo({ scheduledAt: NOW.add({ minutes: 44 }) }));
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "60min" }));
      // Then
      expect(publisher.published).toEqual([]);
      expect(logs.messagesAt("warn")).toEqual([
        {
          event: ReminderLogEvent.TODO_REMINDER_LATE_SKIPPED,
          todoId: 1,
          userId: USER_ID,
          stage: "60min",
          reason: "late-over-15m",
          lateMinutes: 16,
        },
      ]);
    });

    it("한 시간 안에 버린 리마인더가 기준 수에 닿는 순간 한 번만 경보한다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ scheduledAt: NOW.add({ minutes: 44 }) }));

      // When
      for (let index = 0; index <= REMINDER_LATE_SKIP_THRESHOLD; index++) {
        await processTodoReminder(processor, makeJob({ stageLabel: "60min" }));
      }

      // Then
      expect(alert.alerts).toEqual([
        {
          ...ReminderAlerts.LATE_SKIPS_HIGH,
          details: {
            skippedCount: REMINDER_LATE_SKIP_THRESHOLD,
            windowMinutes: REMINDER_LATE_SKIP_WINDOW_MS / 60_000,
          },
        },
      ]);
    });

    it("정확히 15분 늦은 리마인더는 보낸다", async () => {
      // Given
      // 60분 단계가 15분 전에 울렸어야 했다
      reader.todos.set(1, activeTodo({ scheduledAt: NOW.add({ minutes: 45 }) }));
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "60min" }));
      // Then
      expect(publisher.published).toHaveLength(1);
    });

    it("할 일 시각이 지난 10분 단계는 15분 안으로 늦어도 보내지 않고 사유를 남긴다", async () => {
      // Given
      // 10분 단계가 11분 늦었다. 할 일은 1분 전에 시작했다
      reader.todos.set(1, activeTodo({ scheduledAt: NOW.subtract({ minutes: 1 }) }));
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "10min" }));
      // Then
      expect(publisher.published).toEqual([]);
      expect(logs.messagesAt("warn")).toEqual([
        {
          event: ReminderLogEvent.TODO_REMINDER_LATE_SKIPPED,
          todoId: 1,
          userId: USER_ID,
          stage: "10min",
          reason: "todo-started",
          lateMinutes: 11,
        },
      ]);
    });

    it("종일로 바꾼 뒤 이미 꺼낸 작업은 보내지 않는다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ scheduledAt: null }));
      clock.advanceBy({ hours: 3 });
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(publisher.published).toEqual([]);
    });
  });

  describe("투두 유효성 검증", () => {
    it("알림 해제·시간 변경 전 작업을 거르고 현재 맞춤 단계만 보낸다", async () => {
      // Given
      const scheduledAt = NOW.add({ minutes: 17 });
      reader.todos.set(1, activeTodo({ scheduledAt, reminderMinutes: [17] }));
      // When
      await processTodoReminder(processor, makeJob({ stageLabel: "60min" }));
      await processTodoReminder(
        processor,
        makeJob({ stageLabel: "17min", scheduledAtMs: NOW.epochMilliseconds }),
      );
      await processTodoReminder(
        processor,
        makeJob({ stageLabel: "17min", scheduledAtMs: scheduledAt.epochMilliseconds }),
      );
      reader.todos.set(1, activeTodo({ scheduledAt, reminderMinutes: [] }));
      await processTodoReminder(processor, makeJob({ stageLabel: "17min" }));
      // Then
      expect(publisher.published).toHaveLength(1);
      expect(publisher.published[0]?.data).toMatchObject({
        body: expect.stringContaining("17"),
        metadata: { stage: "17min" },
      });
    });
    it("투두가 완료·삭제되었으면 알림을 발송하지 않는다", async () => {
      // Given
      reader.todos.clear();
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(publisher.published).toEqual([]);
    });
  });

  describe("회차 중복 방지", () => {
    it.each([
      { name: "시간 일정은 날짜와 벽시계", scheduledLocalTime: "10:00", key: "2026-11-05T10:00" },
      { name: "벽시계가 빈 행은 날짜만", scheduledLocalTime: null, key: "2026-11-05" },
    ])("[$name]로 회차를 넘긴다", async ({ scheduledLocalTime, key }) => {
      // Given
      reader.todos.set(1, activeTodo({ scheduledLocalTime }));
      // When
      await processTodoReminder(processor, makeJob());
      // Then
      expect(publisher.published[0]?.data).toMatchObject({
        reminderOccurrenceKey: key,
        metadata: { stage: "60min" },
      });
    });

    it("이미 울린 회차는 묶음 발행이 세지 않은 수로 남긴다", async () => {
      // Given
      const alreadyNotified = new AlreadyNotifiedPublisher();
      // When
      await processTodoReminder(
        new TodoReminderQueueProcessor(
          reader,
          seriesOwnerDormancy,
          alreadyNotified.single,
          alreadyNotified.batch,
          localeReader,
          jobQueue,
          clock,
          new RecordReminderLateSkipUseCase({ logger: logs, alert }),
          translator,
        ),
        makeJob(),
      );
      // Then
      expect(logs.messagesAt("log")).toEqual([
        {
          event: ReminderLogEvent.TODO_REMINDER_BATCH_PUBLISHED,
          attempted: 1,
          published: 0,
        },
      ]);
    });
  });

  describe("묶음 처리", () => {
    it("묶음 발행이 실패하는 동안 취소된 작업은 한 건씩 다시 보내지 않는다", async () => {
      // Given
      const controller = new AbortController();
      reader.todos.set(2, activeTodo({ id: 2 }));
      vi.spyOn(publisher, "publishBatch").mockImplementationOnce(async () => {
        controller.abort();
        throw new Error("batch insert failed");
      });

      // When
      const failures = await processor.processBatch([
        envelope("job-1", makeJob({ todoId: 1 }), controller.signal),
        envelope("job-2", makeJob({ todoId: 2 })),
      ]);

      // Then
      expect([...failures.keys()]).toEqual(["job-1"]);
      expect(publisher.published.map(({ data }) => data.todoId)).toEqual([2]);
    });

    it("묶음의 리마인더는 할 일을 한 번 읽고 보낼 것만 한 번에 발행한다", async () => {
      // Given
      reader.todos.set(2, activeTodo({ id: 2 }));
      const jobs = [
        envelope("job-1", makeJob({ todoId: 1 })),
        envelope("job-2", makeJob({ todoId: 2 })),
        envelope("job-3", makeJob({ todoId: 3 })),
      ];
      // When
      const failures = await processor.processBatch(jobs);
      // Then
      expect(failures.size).toBe(0);
      expect(reader.readCount).toBe(1);
      expect(publisher.published.map(({ mode, data }) => [mode, data.todoId])).toEqual([
        ["batch", 1],
        ["batch", 2],
      ]);
    });

    it("같은 소유자의 반복 회차는 휴면을 한 번만 묻는다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ seriesId: "series-1" }));
      reader.todos.set(2, activeTodo({ id: 2, seriesId: "series-1" }));
      // When
      await processor.processBatch([
        envelope("job-1", makeJob({ todoId: 1 })),
        envelope("job-2", makeJob({ todoId: 2 })),
      ]);
      // Then
      expect(seriesOwnerDormancy.askedUserIds).toEqual([USER_ID]);
      expect(publisher.published).toHaveLength(2);
    });

    it("묶음 발행이 실패하면 한 건씩 다시 보내고 그래도 실패한 작업만 돌려준다", async () => {
      // Given
      reader.todos.set(2, activeTodo({ id: 2 }));
      const failing = new BatchFailingPublisher();
      failing.failingTodoIds.add(2);
      const batchProcessor = new TodoReminderQueueProcessor(
        reader,
        seriesOwnerDormancy,
        failing.single,
        failing.batch,
        localeReader,
        jobQueue,
        clock,
        new RecordReminderLateSkipUseCase({ logger: logs, alert }),
        translator,
      );
      // When
      const failures = await batchProcessor.processBatch([
        envelope("job-1", makeJob({ todoId: 1 })),
        envelope("job-2", makeJob({ todoId: 2 })),
      ]);
      // Then
      expect([...failures.keys()]).toEqual(["job-2"]);
      expect(failing.published.map(({ mode, data }) => [mode, data.todoId])).toEqual([
        ["single", 1],
      ]);
    });

    it("한 작업의 휴면 조회가 실패해도 같은 묶음의 다른 리마인더는 보낸다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ seriesId: "series-1" }));
      reader.todos.set(2, activeTodo({ id: 2 }));
      vi.spyOn(seriesOwnerDormancy, "findDormantSince").mockRejectedValue(new Error("down"));
      // When
      const failures = await processor.processBatch([
        envelope("job-1", makeJob({ todoId: 1 })),
        envelope("job-2", makeJob({ todoId: 2 })),
      ]);
      // Then
      expect([...failures.keys()]).toEqual(["job-1"]);
      expect(publisher.published.map(({ data }) => data.todoId)).toEqual([2]);
    });
  });

  describe("다시 알림", () => {
    const NOTIFICATION_ID = 1024;
    const snoozeJob = (remindAt: Temporal.Instant = NOW): TodoReminderRuntimeJob => ({
      name: TODO_REMINDER_SNOOZE_JOB_NAME,
      data: {
        todoId: 1,
        userId: USER_ID,
        notificationId: NOTIFICATION_ID,
        remindAt: remindAt.toString(),
      },
    });

    it.each([
      { locale: "ko", title: TODO_TITLE, body: "다시 알려드려요" },
      { locale: "en", title: TODO_TITLE, body: "Here’s your reminder again" },
    ] as const)(
      "할 일 시각이 지났어도 $locale 다시 알림을 리마인더와 같은 종류·목적으로 보낸다",
      async ({ locale, title, body }) => {
        // Given
        // 10분 전 알림에서 눌러 할 일이 시작된 뒤에 울린다
        reader.todos.set(1, activeTodo({ scheduledAt: NOW.subtract({ minutes: 1 }) }));
        localeReader.locale = locale;
        // When
        await processTodoReminder(processor, snoozeJob());
        // Then
        expect(publisher.published).toEqual([
          {
            mode: "batch",
            data: expect.objectContaining({
              userId: USER_ID,
              type: "TODO_REMINDER",
              purpose: "SCHEDULED_SERVICE",
              campaignKey: SCHEDULER_CAMPAIGN_KEY.TODO_REMINDER_SNOOZED,
              todoId: 1,
              title,
              body,
              metadata: { stage: "snooze", remindAt: toIsoString(NOW) },
              reminderOccurrenceKey: String(NOTIFICATION_ID),
            }),
          },
        ]);
      },
    );

    it.each([
      {
        locale: "ko",
        minutesLeft: 50,
        body: "50분 뒤 시작이에요",
        copyKey: "scheduler.TODO_REMINDER_CUSTOM.default",
      },
      {
        locale: "en",
        minutesLeft: 50,
        body: "Starts in 50 minutes",
        copyKey: "scheduler.TODO_REMINDER_CUSTOM.default",
      },
      {
        locale: "ko",
        minutesLeft: 10,
        body: "곧 시작이에요",
        copyKey: "scheduler.TODO_REMINDER_SNOOZED_BEFORE_START.default",
      },
      {
        locale: "en",
        minutesLeft: 10,
        body: "Starting soon",
        copyKey: "scheduler.TODO_REMINDER_SNOOZED_BEFORE_START.default",
      },
    ] as const)(
      "시작 [$minutesLeft]분 전에 울리면 $locale 문구는 [$body]이다",
      async ({ locale, minutesLeft, body, copyKey }) => {
        // Given
        reader.todos.set(1, activeTodo({ scheduledAt: NOW.add({ minutes: minutesLeft }) }));
        localeReader.locale = locale;
        // When
        await processTodoReminder(processor, snoozeJob());
        // Then
        expect(publisher.published).toEqual([
          {
            mode: "batch",
            data: expect.objectContaining({
              campaignKey: SCHEDULER_CAMPAIGN_KEY.TODO_REMINDER_SNOOZED,
              title: TODO_TITLE,
              body,
              copyKey,
              metadata: { stage: "snooze", remindAt: toIsoString(NOW) },
            }),
          },
        ]);
      },
    );

    it("반복 회차라도 방금 누른 소유자라 휴면을 묻지 않는다", async () => {
      // Given
      reader.todos.set(1, activeTodo({ seriesId: "series-1" }));
      seriesOwnerDormancy.dormantSince = "2026-08-01";
      // When
      await processTodoReminder(processor, snoozeJob());
      // Then
      expect(seriesOwnerDormancy.askedUserIds).toEqual([]);
      expect(publisher.published).toHaveLength(1);
    });

    it("울리기 전에 할 일을 완료·삭제했으면 보내지 않는다", async () => {
      // Given
      reader.todos.clear();
      // When
      await processTodoReminder(processor, snoozeJob());
      // Then
      expect(publisher.published).toEqual([]);
    });

    it("울릴 시각보다 15분을 넘게 늦으면 보내지 않고 사유를 남긴다", async () => {
      // When
      await processTodoReminder(processor, snoozeJob(NOW.subtract({ minutes: 16 })));
      // Then
      expect(publisher.published).toEqual([]);
      expect(logs.messagesAt("warn")).toEqual([
        {
          event: ReminderLogEvent.TODO_REMINDER_LATE_SKIPPED,
          todoId: 1,
          userId: USER_ID,
          stage: "snooze",
          reason: "late-over-15m",
          lateMinutes: 16,
        },
      ]);
    });
  });

  describe("에러 처리", () => {
    it("알림 발송 실패 시 에러가 전파된다 (job runtime 재시도)", async () => {
      // Given
      publisher.failWith = new Error("Push failed");

      // When
      const result = processTodoReminder(processor, makeJob());

      // Then
      await expect(result).rejects.toThrow("Push failed");
    });

    it("DB 조회 실패 시 에러가 전파된다 (job runtime 재시도)", async () => {
      // Given
      reader.failWith = new Error("DB connection failed");

      // When
      const result = processTodoReminder(processor, makeJob());

      // Then
      await expect(result).rejects.toThrow("DB connection failed");
    });
  });
});
