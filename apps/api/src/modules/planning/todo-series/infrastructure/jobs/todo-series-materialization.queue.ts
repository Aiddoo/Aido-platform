import { z } from "zod";

import { JOB_SCHEDULE_TIMEZONE } from "#api/shared/application/job-schedule-timezone";
import { defineQueue, JOB_POLLING_SECONDS } from "#api/shared/application/ports/job-queue.port";
import { DAY_SECONDS } from "#api/shared/domain/time/time-units";

const TODO_SERIES_MATERIALIZATION_JOB_NAME = "materialize-due-series";

// 옛 스케줄이 넣은 작업이 { name, data: {} } 모양이라 그대로 받는다
const todoSeriesMaterializationPayloadSchema = z.object({
  name: z.literal(TODO_SERIES_MATERIALIZATION_JOB_NAME),
  data: z.object({}),
});

const TODO_SERIES_MATERIALIZATION_PAYLOAD = {
  name: TODO_SERIES_MATERIALIZATION_JOB_NAME,
  data: {},
} as const;

// 회차는 90일 앞까지 있어 하루 빠져도 영향이 없고 실행은 멱등이다. 배포로 놓친 실행은 한 번만 보낸다
export const TODO_SERIES_MATERIALIZATION_QUEUE = defineQueue({
  name: "todo-series-materialization.v1",
  payloadSchema: todoSeriesMaterializationPayloadSchema,
  retry: {
    retryLimit: 2,
    retryDelaySeconds: 30,
    retryBackoff: true,
    expireInSeconds: 10 * 60,
    retentionSeconds: 7 * DAY_SECONDS,
    deleteAfterSeconds: DAY_SECONDS,
  },
  worker: { localConcurrency: 1, pollingIntervalSeconds: JOB_POLLING_SECONDS.BACKGROUND },
  schedules: [
    {
      key: "daily-todo-series-materialization-scheduler",
      cron: "10 3 * * *",
      timezone: JOB_SCHEDULE_TIMEZONE,
      missed: "once",
      payload: TODO_SERIES_MATERIALIZATION_PAYLOAD,
    },
  ],
});
