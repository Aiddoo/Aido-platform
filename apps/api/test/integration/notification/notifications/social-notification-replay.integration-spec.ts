import { eq, sql } from "drizzle-orm";

import { NotificationQueueAdapter } from "#api/modules/notification/notifications/infrastructure/jobs/notification-queue.adapter";
import { NotificationQueueProcessor } from "#api/modules/notification/notifications/infrastructure/jobs/notification-queue.processor";
import {
  NOTIFICATION_QUEUE,
  NotificationRuntimeJobSchema,
} from "#api/modules/notification/notifications/infrastructure/jobs/notification.queue";
import {
  notification,
  pushDispatch,
  pushDispatchOutbox,
  user,
} from "#api/platform/database/schema/index";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import {
  NOTIFICATION_FIXTURE_ACTOR_ID,
  NOTIFICATION_FIXTURE_USER_ID,
} from "#test/fixtures/notification/notification.fixture";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import {
  type CriticalQueueProcessorHarness,
  createCriticalQueueProcessorHarness,
} from "#test/integration/helpers/critical-queue-processor.harness";
import { WORKER_WAIT } from "#test/integration/helpers/fast-job-timing";
import { createUserDatabaseFixture } from "#test/setup/user-database-fixture";

const people = {
  senderId: NOTIFICATION_FIXTURE_ACTOR_ID,
  receiverId: NOTIFICATION_FIXTURE_USER_ID,
  senderName: "민재",
};
const reminderNudge = { ...people, nudgeId: 7 };
const todoNudge = { ...reminderNudge, todoId: 42, todoTitle: "산책" };
const cheer = { ...people, cheerId: 7 };

describe("NotificationQueueProcessor — 콕·응원 재전달 (실제 PostgreSQL + pg-boss)", () => {
  let harness: CriticalQueueProcessorHarness;

  beforeAll(async () => {
    harness = await createCriticalQueueProcessorHarness();
  }, 60_000);

  beforeEach(async () => {
    await harness.cleanup();
    await createUserDatabaseFixture(
      harness.client,
      {
        id: people.receiverId,
        email: "receiver@example.com",
        userTag: "SOCIAL01",
        status: "ACTIVE",
      },
      {
        preference: { pushEnabled: true, nightPushEnabled: true, locale: "ko" },
        pushTokens: {
          token: "fake-social-token",
          deviceId: "social-device",
          platform: "IOS",
          appVersion: "1.8.0",
          updatedAt: nowInstant(),
        },
      },
    );
  });

  afterAll(async () => {
    await harness?.close();
  });

  it.each([
    { source: "할 일 콕", data: todoNudge },
    { source: "독촉 콕", data: reminderNudge },
  ])(
    "구 키로 [$source]이 남아 있어도 같은 번호의 두 콕과 응원을 각각 한 번 보낸다",
    async ({ data }) => {
      // Given
      const queue = harness.module.get(NotificationQueueAdapter);
      const processor = harness.module.get(NotificationQueueProcessor);
      const unitOfWork = harness.module.get(UnitOfWorkPort);
      const legacyJob = await harness.jobQueue.enqueue(
        NOTIFICATION_QUEUE,
        { name: "nudge-sent", data },
        { idempotencyKey: "nudge-7" },
      );
      expect(legacyJob).not.toBeNull();
      const publish = () =>
        unitOfWork.run(async () => {
          await queue.enqueueNudgeSent(todoNudge);
          await queue.enqueueNudgeSent(reminderNudge);
          await queue.enqueueCheerSent(cheer);
        });

      // When
      await Promise.all([publish(), publish()]);
      const jobs = await vi.waitFor(async () => {
        const stored = await harness.boss.findJobs(NOTIFICATION_QUEUE.name);
        expect(stored.map(({ state }) => state)).toEqual(["completed", "completed", "completed"]);
        return stored;
      }, WORKER_WAIT);
      // 커밋 뒤 작업 완료를 기록하기 전에 멈춘 worker가 받는 저장 payload를 그대로 재생한다.
      for (const job of jobs) {
        await processor.process(NotificationRuntimeJobSchema.parse(job.data));
      }

      // Then
      const rows = await harness.client.query.notification.findMany({
        columns: { type: true, nudgeId: true, cheerId: true, todoId: true },
        where: { userId: people.receiverId },
      });
      expect(rows).toHaveLength(3);
      expect(rows).toEqual(
        expect.arrayContaining([
          { type: "NUDGE_RECEIVED", nudgeId: 7, cheerId: null, todoId: 42 },
          { type: "NUDGE_RECEIVED", nudgeId: 7, cheerId: null, todoId: null },
          { type: "CHEER_RECEIVED", nudgeId: null, cheerId: 7, todoId: null },
        ]),
      );
      await expectSingleDeliveries(3);
      const friendId = people.senderId;
      expect(harness.pushProvider.getSentPayloads().map(({ data }) => data)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            navigation: { kind: "NUDGE", nudgeId: 7 },
            context: { friendId, nudgeId: 7, todoId: 42 },
          }),
          expect.objectContaining({
            navigation: { kind: "FRIEND_FEED", friendId },
            context: { friendId, nudgeId: 7 },
          }),
          expect.objectContaining({
            navigation: { kind: "CHEER", friendId, cheerId: 7 },
            context: { friendId, cheerId: 7 },
          }),
        ]),
      );
    },
  );

  it.each([
    { source: "할 일 콕", job: { name: "nudge-sent", data: todoNudge } },
    { source: "독촉 콕", job: { name: "nudge-sent", data: reminderNudge } },
    { source: "응원", job: { name: "cheer-sent", data: cheer } },
  ] as const)("[$source] 작업을 동시에 받아도 알림과 발송 의도는 한 건이다", async ({ job }) => {
    // Given
    const processor = harness.module.get(NotificationQueueProcessor);

    // When
    const { results } = await harness.client.transaction(async (transaction) => {
      // 수신자 FK 확인에서 첫 INSERT를 멈춰 두 번째 실행이 커밋 전에 진입하도록 한다.
      await transaction
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, people.receiverId))
        .for("update");
      const pending = Promise.allSettled([processor.process(job), processor.process(job)]);
      await vi.waitFor(
        async () => {
          const waiting = await harness.client.execute<{ count: number }>(sql`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
          `);
          expect(waiting.rows[0]?.count).toBe(2);
        },
        { timeout: 4000, interval: 10 },
      );
      return { results: pending };
    });

    // Then
    expect((await results).map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await harness.client.$count(notification)).toBe(1);
    await expectSingleDeliveries(1);
  });

  it("커밋 전에 중단한 작업을 다시 처리하고 같은 수신자의 다음 콕과 응원도 보낸다", async () => {
    // Given
    const unitOfWork = harness.module.get(UnitOfWorkPort);
    const processor = harness.module.get(NotificationQueueProcessor);
    const firstNudge = { name: "nudge-sent", data: todoNudge } as const;
    const firstCheer = { name: "cheer-sent", data: cheer } as const;
    const interrupted = unitOfWork.run(async () => {
      await processor.process(firstNudge);
      await processor.process(firstCheer);
      throw new Error("before commit");
    });
    await expect(interrupted).rejects.toThrow("before commit");
    expect(await harness.client.$count(notification)).toBe(0);
    expect(await harness.client.$count(pushDispatch)).toBe(0);
    expect(await harness.client.$count(pushDispatchOutbox)).toBe(0);

    // When
    await processor.process(firstNudge);
    await processor.process(firstCheer);
    await processor.process({ name: "nudge-sent", data: { ...todoNudge, nudgeId: 8 } });
    await processor.process({ name: "cheer-sent", data: { ...cheer, cheerId: 8 } });

    // Then
    const rows = await harness.client.query.notification.findMany({
      columns: { nudgeId: true, cheerId: true },
      orderBy: { id: "asc" },
    });
    expect(rows).toEqual([
      { nudgeId: 7, cheerId: null },
      { nudgeId: null, cheerId: 7 },
      { nudgeId: 8, cheerId: null },
      { nudgeId: null, cheerId: 8 },
    ]);
    await expectSingleDeliveries(4);
  });

  async function expectSingleDeliveries(count: number) {
    expect(await harness.client.$count(pushDispatch)).toBe(count);
    expect(await harness.client.$count(pushDispatchOutbox)).toBe(count);
    await expect
      .poll(() => harness.client.$count(pushDispatch, eq(pushDispatch.status, "SENT")), WORKER_WAIT)
      .toBe(count);
    expect(harness.pushProvider.getSentPayloads()).toHaveLength(count);
  }
});
