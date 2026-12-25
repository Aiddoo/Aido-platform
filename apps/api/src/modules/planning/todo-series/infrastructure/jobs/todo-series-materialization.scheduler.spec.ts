import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";

import { TODO_SERIES_MATERIALIZATION_QUEUE } from "./todo-series-materialization.queue.js";
import { TodoSeriesMaterializationScheduler } from "./todo-series-materialization.scheduler.js";

describe("TodoSeriesMaterializationScheduler — 매일 스케줄 등록", () => {
  it("매일 KST 03:10 스케줄을 등록하고, 놓친 실행은 pg-boss가 한 번 보내게 맡긴다", async () => {
    // Given
    const jobQueue = new InMemoryJobQueue();
    const scheduler = new TodoSeriesMaterializationScheduler(jobQueue);

    // When
    scheduler.onModuleInit();
    await scheduler.schedulerRegistration;

    // Then
    expect(jobQueue.scheduledQueues).toEqual(["todo-series-materialization.v1"]);
    expect(TODO_SERIES_MATERIALIZATION_QUEUE.schedules).toEqual([
      expect.objectContaining({ cron: "10 3 * * *", timezone: "Asia/Seoul", missed: "once" }),
    ]);
    expect(jobQueue.jobs).toEqual([]);
  });
});
