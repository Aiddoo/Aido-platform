import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryExclusiveRunner } from "#test/doubles/platform/in-memory-exclusive-runner";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";
import { createSocialDigestEnqueueRequestFixture } from "#test/fixtures/notification/social-digest.fixture";

import { RetryTimezoneReminderGroupUseCase } from "../../application/use-cases/retry-timezone-reminder-group.use-case.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { TimezoneReminderQueueAdapter } from "./timezone-reminder-queue.adapter.js";
import { TimezoneReminderQueueProcessor } from "./timezone-reminder-queue.processor.js";
import { TimezoneReminderSweepScheduler } from "./timezone-reminder-sweep.scheduler.js";
import {
  TIMEZONE_REMINDER_QUEUE,
  TIMEZONE_REMINDER_RETRY_QUEUE,
  TimezoneReminderJobName,
} from "./timezone-reminder.queue.js";

const NOW = Temporal.Instant.from("2026-11-10T09:00:00Z");

describe("TimezoneReminderQueueAdapter — 리마인더 큐 등록", () => {
  let jobQueue: InMemoryJobQueue;
  let service: TimezoneReminderQueueAdapter;

  beforeEach(() => {
    jobQueue = new InMemoryJobQueue();
    service = new TimezoneReminderQueueAdapter(jobQueue, new FixedClock(NOW));
  });

  it("리마인더 시간 변경을 판별 가능한 메시지로 등록한다", async () => {
    // Given
    const request = {
      userId: UserId.reconstitute("user-1"),
      timezone: "Asia/Seoul",
      morningReminderHour: 8,
      morningReminderMinute: 0,
    };

    // When
    service.enqueueReminderHourChanged(request);

    // Then
    await vi.waitFor(() => {
      expect(jobQueue.jobsIn(TIMEZONE_REMINDER_QUEUE)).toEqual([
        expect.objectContaining({
          payload: {
            name: TimezoneReminderJobName.REMINDER_HOUR_CHANGED,
            data: { ...request, userId: "user-1" },
          },
        }),
      ]);
    });
  });

  it("친구 활동 요약은 기존 작업 형식을 유지하고 90분 뒤 시작한다", async () => {
    // Given
    const request = createSocialDigestEnqueueRequestFixture();

    // When
    await service.enqueueSocialDigest(request);

    // Then
    const [job] = jobQueue.jobsIn(TIMEZONE_REMINDER_QUEUE);
    expect(job?.payload).toEqual({
      name: TimezoneReminderJobName.SOCIAL_DIGEST,
      data: { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_1] },
    });
    expect(job?.options.startAfter).toEqual(NOW.add({ minutes: 90 }));
  });

  it("같은 현지 날짜와 시간대의 수신자 묶음은 순서가 달라도 요약을 한 번만 예약한다", async () => {
    // Given
    const request = createSocialDigestEnqueueRequestFixture({
      recipientUserIds: [
        UserId.reconstitute(TEST_CUID.USER_1),
        UserId.reconstitute(TEST_CUID.USER_2),
      ],
    });

    // When
    await service.enqueueSocialDigest(request);
    await service.enqueueSocialDigest({
      ...request,
      recipientUserIds: request.recipientUserIds.toReversed(),
    });
    await service.enqueueSocialDigest({ ...request, timezone: "Asia/Tokyo" });
    await service.enqueueSocialDigest({
      ...request,
      recipientUserIds: [UserId.reconstitute(TEST_CUID.USER_3)],
    });
    await service.enqueueSocialDigest({
      ...request,
      notificationDate: request.notificationDate.add({ days: 1 }),
    });

    // Then
    const data = jobQueue
      .jobsIn(TIMEZONE_REMINDER_QUEUE)
      .map(({ payload }) => TIMEZONE_REMINDER_QUEUE.payloadSchema.parse(payload).data);
    expect(data).toEqual([
      { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_1, TEST_CUID.USER_2] },
      { timezone: "Asia/Tokyo", recipientUserIds: [TEST_CUID.USER_1, TEST_CUID.USER_2] },
      { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_3] },
      { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_1, TEST_CUID.USER_2] },
    ]);
  });

  it("매분 sweep 스케줄을 서울 시간 기준·놓친 실행 하나로 등록한다", async () => {
    // Given
    const scheduler = new TimezoneReminderSweepScheduler(jobQueue);

    // When
    scheduler.onModuleInit();
    await scheduler.schedulerRegistration;

    // Then
    expect(jobQueue.scheduledQueues).toEqual([TIMEZONE_REMINDER_QUEUE.name]);
    expect(TIMEZONE_REMINDER_QUEUE.schedules).toEqual([
      expect.objectContaining({
        key: "tz-reminder-sweep-scheduler",
        cron: "* * * * *",
        timezone: "Asia/Seoul",
        missed: "once",
      }),
    ]);
  });

  it("같은 분과 시간대 묶음은 순서가 달라도 한 번만 등록하고 다른 분과 묶음은 구분한다", async () => {
    // Given
    const timezones = ["Asia/Tokyo", "Asia/Seoul"];
    const group = { minute: NOW, timezones };

    // When
    await service.enqueueRetries([group, { minute: NOW, timezones: ["Europe/London"] }]);
    await service.enqueueRetries([
      { minute: NOW, timezones: timezones.toReversed() },
      { minute: NOW.add({ minutes: 1 }), timezones },
    ]);

    // Then
    expect(jobQueue.jobsIn(TIMEZONE_REMINDER_QUEUE)).toEqual([]);
    expect(jobQueue.jobsIn(TIMEZONE_REMINDER_RETRY_QUEUE).map(({ payload }) => payload)).toEqual([
      { minute: "2026-11-10T09:00:00.000Z", timezones: ["Asia/Tokyo", "Asia/Seoul"] },
      { minute: "2026-11-10T09:00:00.000Z", timezones: ["Europe/London"] },
      { minute: "2026-11-10T09:01:00.000Z", timezones: ["Asia/Tokyo", "Asia/Seoul"] },
    ]);
  });

  it("실패한 묶음을 새 worker가 꺼내도 봄 DST 틈의 원래 알림 시각을 복원한다", async () => {
    // Given
    const minute = Temporal.Instant.from("2027-03-14T07:00:00Z");
    const timezones = ["America/New_York", "America/Toronto"];
    await service.enqueueRetries([{ minute, timezones }]);
    const contexts: TimezoneContext[] = [];
    const retry = new RetryTimezoneReminderGroupUseCase({
      dueReminders: {
        execute: async (context) => {
          contexts.push(context);
        },
      },
      clock: new FixedClock(minute.add({ minutes: 4 })),
      exclusiveRunner: new InMemoryExclusiveRunner(),
      logger: new SilentLogger(),
    });
    const idle = { execute: async () => undefined };
    const worker = new TimezoneReminderQueueProcessor(idle, idle, idle, retry, jobQueue);
    await worker.onModuleInit();

    // When
    await jobQueue.drain(TIMEZONE_REMINDER_RETRY_QUEUE);

    // Then
    expect(contexts).toEqual([
      expect.objectContaining({
        timezones,
        localHour: 3,
        localMinute: 0,
        reminderTimes: expect.arrayContaining([{ hour: 2, minute: 30 }]),
      }),
    ]);
  });
});
