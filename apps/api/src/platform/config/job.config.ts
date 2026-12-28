import type { ConfigType } from "@nestjs/config";

import { defineConfig } from "./define-config.js";
import { jobSchema } from "./schemas/job.schema.js";

export const jobConfig = defineConfig(
  "job",
  jobSchema.transform((env) => ({
    schema: env.JOB_SCHEMA,
    shutdownTimeoutMs: env.JOB_SHUTDOWN_TIMEOUT_MS,
    workerEnabled: env.JOB_WORKER_ENABLED && !env.JOB_WORKER_HANDOFF,
    workerHandoff: env.JOB_WORKER_HANDOFF,
    poolMax: env.JOB_POOL_MAX,
    listenNotifyEnabled: env.JOB_LISTEN_NOTIFY_ENABLED,
  })),
  (env) => ({
    JOB_SCHEMA: env.JOB_SCHEMA,
    JOB_SHUTDOWN_TIMEOUT_MS: env.JOB_SHUTDOWN_TIMEOUT_MS,
    JOB_WORKER_ENABLED: env.JOB_WORKER_ENABLED,
    JOB_WORKER_HANDOFF: env.JOB_WORKER_HANDOFF,
    JOB_POOL_MAX: env.JOB_POOL_MAX,
    JOB_LISTEN_NOTIFY_ENABLED: env.JOB_LISTEN_NOTIFY_ENABLED,
  }),
);

export type JobQueueRuntimeConfig = Pick<
  ConfigType<typeof jobConfig>,
  "shutdownTimeoutMs" | "workerEnabled" | "listenNotifyEnabled"
>;
