import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { UserLogEvent } from "#api/modules/identity/users/application/users.log-events";
import { runInBackground } from "#api/platform/jobs/non-blocking-init";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";

import { ACCOUNT_PURGE_QUEUE } from "./account-purge.queue.js";

@Injectable()
export class AccountPurgeScheduler implements OnModuleInit {
  readonly #logger = new Logger(AccountPurgeScheduler.name);
  schedulerRegistration: Promise<void> = Promise.resolve();

  readonly #jobQueue: Pick<JobQueuePort, "registerSchedules">;

  constructor(jobQueue: JobQueuePort) {
    this.#jobQueue = jobQueue;
  }

  onModuleInit(): void {
    // Queue 장애가 API 부팅을 막지 않도록 등록 완료를 백그라운드에서 기다린다.
    this.schedulerRegistration = runInBackground(
      this.#logger,
      "Account purge scheduler registration",
      async () => {
        await this.#jobQueue.registerSchedules(ACCOUNT_PURGE_QUEUE);
        this.#logger.log({ event: UserLogEvent.ACCOUNT_PURGE_SCHEDULER_REGISTERED });
      },
    );
  }
}
