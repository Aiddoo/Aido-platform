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
import { socialDigestJobKey, timezoneReminderRetryJobKey } from "./reminder-job-keys.constants.js";
import {
  TIMEZONE_REMINDER_QUEUE,
  TIMEZONE_REMINDER_RETRY_QUEUE,
  TimezoneReminderJobName,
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
    const jobName = TimezoneReminderJobName.REMINDER_HOUR_CHANGED;
    this.#jobQueue
      .enqueue(TIMEZONE_REMINDER_QUEUE, {
        name: jobName,
        data: { ...request, userId: request.userId.value },
      })
      .then(() => {
        this.#logger.debug({ event: NotificationJobLogEvent.JOB_ENQUEUED, jobName });
      })
      .catch(() => {
        this.#logger.error({ event: NotificationJobLogEvent.ENQUEUE_FAILED });
      });
  }

  async enqueueSocialDigest(request: SocialDigestEnqueueRequest): Promise<void> {
    await this.#jobQueue.enqueue(
      TIMEZONE_REMINDER_QUEUE,
      {
        name: TimezoneReminderJobName.SOCIAL_DIGEST,
        data: {
          timezone: request.timezone,
          recipientUserIds: request.recipientUserIds.map((userId) => userId.value),
        },
      },
      {
        idempotencyKey: socialDigestJobKey(request),
        startAfter: this.#clock.now().add({ milliseconds: SOCIAL_DIGEST_DELAY_MS }),
      },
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
}
