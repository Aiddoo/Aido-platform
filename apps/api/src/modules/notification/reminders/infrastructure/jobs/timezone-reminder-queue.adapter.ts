import { Injectable, Logger } from "@nestjs/common";

import { ClockPort } from "#api/shared/application/ports/clock.port";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { toIsoString } from "#api/shared/domain/time/instant";

import { NotificationJobLogEvent } from "../../../shared/application/notification-job.log-events.js";
import { SOCIAL_DIGEST_DELAY_MS } from "../../../shared/domain/notification-campaign.constants.js";
import {
  type ReminderHourChangedRequest,
  type SocialDigestEnqueueRequest,
  TimezoneReminderEnqueuerPort,
  type TimezoneReminderRetry,
} from "../../application/ports/timezone-reminder-enqueuer.port.js";
import { timezoneReminderRetryJobKey } from "./reminder-job-keys.constants.js";
import {
  TIMEZONE_REMINDER_QUEUE,
  TIMEZONE_REMINDER_RETRY_QUEUE,
  TimezoneReminderJobName,
  type TimezoneReminderRuntimeJob,
} from "./timezone-reminder.queue.js";

@Injectable()
export class TimezoneReminderQueueAdapter extends TimezoneReminderEnqueuerPort {
  readonly #logger = new Logger(TimezoneReminderQueueAdapter.name);
  readonly #jobQueue: JobQueuePort;
  readonly #clock: ClockPort;

  constructor(jobQueue: JobQueuePort, clock: ClockPort) {
    super();
    this.#jobQueue = jobQueue;
    this.#clock = clock;
  }

  enqueueReminderHourChanged(request: ReminderHourChangedRequest): void {
    this.#enqueueInBackground({
      name: TimezoneReminderJobName.REMINDER_HOUR_CHANGED,
      data: { ...request, userId: request.userId.value },
    });
  }

  enqueueSocialDigest(request: SocialDigestEnqueueRequest): void {
    this.#enqueueInBackground(
      {
        name: TimezoneReminderJobName.SOCIAL_DIGEST,
        data: {
          timezone: request.timezone,
          recipientUserIds: request.recipientUserIds.map((userId) => userId.value),
        },
      },
      this.#clock.now().add({ milliseconds: SOCIAL_DIGEST_DELAY_MS }),
    );
  }

  enqueueRetries(groups: readonly TimezoneReminderRetry[]): Promise<void> {
    return this.#jobQueue.enqueueMany(
      TIMEZONE_REMINDER_RETRY_QUEUE,
      groups.map((group) => ({
        payload: { minute: toIsoString(group.minute), timezones: [...group.timezones] },
        idempotencyKey: timezoneReminderRetryJobKey(group),
      })),
    );
  }

  #enqueueInBackground(job: TimezoneReminderRuntimeJob, startAfter?: Temporal.Instant): void {
    this.#jobQueue
      .enqueue(TIMEZONE_REMINDER_QUEUE, job, startAfter == null ? {} : { startAfter })
      .then(() => {
        this.#logger.debug({ event: NotificationJobLogEvent.JOB_ENQUEUED, jobName: job.name });
      })
      .catch(() => {
        this.#logger.error({ event: NotificationJobLogEvent.ENQUEUE_FAILED });
      });
  }
}
