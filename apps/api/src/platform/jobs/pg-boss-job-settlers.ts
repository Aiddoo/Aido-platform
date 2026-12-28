import type { JobResult } from "pg-boss";

import { withJobSignal } from "#api/shared/application/job-cancellation";
import type { JobBatchFailures, JobEnvelope } from "#api/shared/application/ports/job-queue.port";

// 작업 묶음 결과를 pg-boss perJobResults 모양으로 정리한다. 실패한 작업마다 onFailure로 보고한다
export type JobFailureReporter<TPayload extends object> = (
  job: JobEnvelope<TPayload>,
  error: unknown,
) => void;

export type JobSettler<TPayload extends object> = (
  jobs: readonly JobEnvelope<TPayload>[],
  onFailure: JobFailureReporter<TPayload>,
) => Promise<JobResult[]>;

// 다른 작업을 기다리는 동안에도 먼저 끝난 작업의 소유권을 잃을 수 있다.
function jobResult(job: JobEnvelope, failures?: JobBatchFailures): JobResult {
  if (job.signal.aborted) {
    return { id: job.id, status: "failed", output: { reason: "aborted" } };
  }
  if (failures?.has(job.id)) {
    return { id: job.id, status: "failed", output: failures.get(job.id) };
  }
  return { id: job.id, status: "completed" };
}

// 묶음 통째의 실패는 작업마다 보고한 뒤 다시 던져 pg-boss가 묶음을 실패로 적게 한다
async function runBatch<TPayload extends object, TResult>(
  jobs: readonly JobEnvelope<TPayload>[],
  handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<TResult>,
  onFailure: JobFailureReporter<TPayload>,
): Promise<TResult | undefined> {
  const active = jobs.filter((job) => !job.signal.aborted);
  const [first] = active;
  if (first == null) {
    return undefined;
  }
  try {
    if (active.length === 1) {
      return await withJobSignal(first.signal, () => handler(active));
    }
    return await handler(active);
  } catch (error) {
    for (const job of active) {
      if (!job.signal.aborted) {
        onFailure(job, error);
      }
    }
    throw error;
  }
}

export async function settleWholeBatch<TPayload extends object>(
  jobs: readonly JobEnvelope<TPayload>[],
  handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<void>,
  onFailure: JobFailureReporter<TPayload>,
): Promise<JobResult[]> {
  await runBatch(jobs, handler, onFailure);
  return jobs.map((job) => jobResult(job));
}

export async function settleBatchFailures<TPayload extends object>(
  jobs: readonly JobEnvelope<TPayload>[],
  handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<JobBatchFailures>,
  onFailure: JobFailureReporter<TPayload>,
): Promise<JobResult[]> {
  const failures = await runBatch(jobs, handler, onFailure);
  return jobs.map((job) => {
    if (!job.signal.aborted && failures?.has(job.id)) {
      onFailure(job, failures.get(job.id));
    }
    return jobResult(job, failures);
  });
}

export async function settleEachJob<TPayload extends object>(
  jobs: readonly JobEnvelope<TPayload>[],
  handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<void>,
  onFailure: JobFailureReporter<TPayload>,
): Promise<JobResult[]> {
  const failures = new Map<string, unknown>();
  for (const job of jobs) {
    if (job.signal.aborted) {
      continue;
    }
    try {
      await withJobSignal(job.signal, () => handler([job]));
    } catch (error) {
      if (!job.signal.aborted) {
        onFailure(job, error);
        failures.set(job.id, error);
      }
    }
  }
  return jobs.map((job) => jobResult(job, failures));
}
