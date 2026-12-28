import type { JobQueueRuntimeConfig } from "#api/platform/config/job.config";

export function createJobQueueConfig(
  overrides: Partial<JobQueueRuntimeConfig> = {},
): JobQueueRuntimeConfig {
  return {
    shutdownTimeoutMs: 10_000,
    workerEnabled: true,
    listenNotifyEnabled: false,
    ...overrides,
  };
}
