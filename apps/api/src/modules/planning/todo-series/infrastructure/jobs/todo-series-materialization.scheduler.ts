import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { runInBackground } from "#api/platform/jobs/non-blocking-init";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";

import { TodoSeriesLogEvent } from "../../application/todo-series.log-events.js";
import { TODO_SERIES_MATERIALIZATION_QUEUE } from "./todo-series-materialization.queue.js";

@Injectable()
export class TodoSeriesMaterializationScheduler implements OnModuleInit {
  readonly #logger = new Logger(TodoSeriesMaterializationScheduler.name);
  readonly #jobQueue: JobQueuePort;
  schedulerRegistration: Promise<void> = Promise.resolve();

  constructor(jobQueue: JobQueuePort) {
    this.#jobQueue = jobQueue;
  }

  onModuleInit(): void {
    // Queue 장애가 API 부팅을 막지 않도록 등록 완료를 백그라운드에서 기다린다.
    this.schedulerRegistration = runInBackground(
      this.#logger,
      "Todo series materialization scheduler registration",
      async () => {
        await this.#jobQueue.registerSchedules(TODO_SERIES_MATERIALIZATION_QUEUE);
        this.#logger.log({ event: TodoSeriesLogEvent.MATERIALIZE_SCHEDULER_REGISTERED });
      },
    );
  }
}
