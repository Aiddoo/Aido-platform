import type { QueueDefinition } from "#api/shared/application/ports/job-queue.port";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";

import { ACCOUNT_PURGE_QUEUE } from "./account-purge.queue.js";
import { AccountPurgeScheduler } from "./account-purge.scheduler.js";

class ControlledScheduleQueue extends InMemoryJobQueue {
  scheduleOutcome: () => Promise<void> = async () => undefined;

  override async registerSchedules(queue: QueueDefinition<object>): Promise<void> {
    await this.scheduleOutcome();
    await super.registerSchedules(queue);
  }
}

describe("AccountPurgeScheduler — 일일 스케줄 등록", () => {
  let jobQueue: ControlledScheduleQueue;
  let job: AccountPurgeScheduler;

  beforeEach(() => {
    jobQueue = new ControlledScheduleQueue();
    job = new AccountPurgeScheduler(jobQueue);
  });

  it("매일 KST 03:00 스케줄을 등록하고, 놓친 실행은 pg-boss가 한 번 보내게 맡긴다", async () => {
    // When
    job.onModuleInit();
    await job.schedulerRegistration;

    // Then
    expect(jobQueue.scheduledQueues).toEqual(["account-purge.v1"]);
    expect(ACCOUNT_PURGE_QUEUE.schedules).toEqual([
      expect.objectContaining({
        key: "daily-account-purge-scheduler",
        cron: "0 3 * * *",
        timezone: "Asia/Seoul",
        missed: "once",
      }),
    ]);
    expect(jobQueue.jobs).toEqual([]);
  });

  it("스케줄 등록이 대기 중이어도 API 부팅은 즉시 계속된다", async () => {
    // Given
    let release = (): void => undefined;
    jobQueue.scheduleOutcome = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });

    // When
    const result = job.onModuleInit();

    // Then
    try {
      expect(result).toBeUndefined();
      expect(jobQueue.jobs).toEqual([]);
    } finally {
      release();
      await job.schedulerRegistration;
    }
  });

  it("스케줄 등록 실패는 부팅 실패로 전파하지 않는다", async () => {
    // Given
    jobQueue.scheduleOutcome = () => Promise.reject(new Error("Queue unavailable"));

    // When
    job.onModuleInit();

    // Then
    await expect(job.schedulerRegistration).resolves.toBeUndefined();
    expect(jobQueue.jobs).toEqual([]);
  });
});
