import { z } from "zod";

import { JOB_SCHEDULE_TIMEZONE } from "#api/shared/application/job-schedule-timezone";
import {
  defineQueue,
  JOB_POLLING_SECONDS,
  type JobRetryPolicy,
} from "#api/shared/application/ports/job-queue.port";
import { DAY_SECONDS, MINUTE_MS, SECOND_MS } from "#api/shared/domain/time/time-units";

import { REMINDER_LATE_LIMIT_MINUTES } from "../../../shared/domain/reminder-occurrence.domain-service.js";

export const TimezoneReminderJobName = {
  SWEEP_REMINDERS: "sweep-reminders",
  REMINDER_HOUR_CHANGED: "reminder-hour-changed",
  SOCIAL_DIGEST: "social-digest",
} as const;

const TIMEZONE_REMINDER_RETRY = {
  retryLimit: 2,
  retryDelaySeconds: 5,
  retryBackoff: true,
  expireInSeconds: 10 * 60,
  retentionSeconds: DAY_SECONDS,
  deleteAfterSeconds: DAY_SECONDS,
} as const satisfies JobRetryPolicy;

const ReminderHourChangedJobDataSchema = z.object({
  userId: z.string().min(1),
  timezone: z.string().min(1),
  morningReminderHour: z.int().optional(),
  morningReminderMinute: z.int().optional(),
  eveningReminderHour: z.int().optional(),
  eveningReminderMinute: z.int().optional(),
});

const SocialDigestJobDataSchema = z.object({
  timezone: z.string().min(1),
  recipientUserIds: z.array(z.string().min(1)),
});

export const TimezoneReminderRuntimeJobSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal(TimezoneReminderJobName.SWEEP_REMINDERS),
    data: z.object({}),
  }),
  z.object({
    name: z.literal(TimezoneReminderJobName.REMINDER_HOUR_CHANGED),
    data: ReminderHourChangedJobDataSchema,
  }),
  z.object({
    name: z.literal(TimezoneReminderJobName.SOCIAL_DIGEST),
    data: SocialDigestJobDataSchema,
  }),
]);

export type TimezoneReminderRuntimeJob = z.output<typeof TimezoneReminderRuntimeJobSchema>;

// 놓친 분은 마지막으로 끝낸 분(ScheduledSweepCursor)부터 sweep이 따라잡으므로 놓친 실행은 하나만 보낸다
export const TIMEZONE_REMINDER_QUEUE = defineQueue({
  name: "timezone-reminder.v1",
  payloadSchema: TimezoneReminderRuntimeJobSchema,
  retry: TIMEZONE_REMINDER_RETRY,
  worker: { localConcurrency: 1, pollingIntervalSeconds: JOB_POLLING_SECONDS.SCHEDULED },
  schedules: [
    {
      key: "tz-reminder-sweep-scheduler",
      cron: "* * * * *",
      timezone: JOB_SCHEDULE_TIMEZONE,
      missed: "once",
      payload: { name: TimezoneReminderJobName.SWEEP_REMINDERS, data: {} },
    },
  ],
});

// 매분 시작하는 sweep과 재시도가 같은 시각에 반복해서 잠금을 다투지 않도록 한다.
const GROUP_RETRY_DELAY_SECONDS = 45;
const GROUP_RETRY_WINDOW_SECONDS = REMINDER_LATE_LIMIT_MINUTES * (MINUTE_MS / SECOND_MS);

// 이전 worker가 알지 못하는 재시도 payload를 꺼내지 않도록 정기 sweep 큐와 분리한다.
export const TIMEZONE_REMINDER_RETRY_QUEUE = defineQueue({
  name: "notification.timezone-reminder-retry.v1",
  payloadSchema: z.object({
    minute: z.iso.datetime(),
    timezones: z.array(z.string()).min(1),
  }),
  retry: {
    ...TIMEZONE_REMINDER_RETRY,
    // 밀린 분을 처리하는 sweep과 잠금이 겹쳐도 발송 기한 전에 재시도를 소진하지 않는다.
    retryLimit: Math.ceil(GROUP_RETRY_WINDOW_SECONDS / GROUP_RETRY_DELAY_SECONDS),
    retryDelaySeconds: GROUP_RETRY_DELAY_SECONDS,
    retryBackoff: false,
  },
  worker: {
    localConcurrency: 1,
    pollingIntervalSeconds: JOB_POLLING_SECONDS.SCHEDULED,
    batchSize: 5,
    burstWhenBatchFull: true,
    isolateJobFailures: true,
  },
});
