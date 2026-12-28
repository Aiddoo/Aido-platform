import { createHash } from "node:crypto";

import type { JobInsert } from "pg-boss";
import { stringify } from "uuid";

import type { JobRetryPolicy, QueueDefinition } from "#api/shared/application/ports/job-queue.port";
import { instantToDate } from "#api/shared/domain/time/instant";

interface JobTiming {
  readonly idempotencyKey?: string;
  readonly executionKey?: string;
  readonly startAfter?: Temporal.Instant;
}

export function toPgBossRetryOptions(retry: JobRetryPolicy) {
  return {
    retryLimit: retry.retryLimit,
    retryDelay: retry.retryDelaySeconds,
    retryBackoff: retry.retryBackoff,
    expireInSeconds: retry.expireInSeconds,
    retentionSeconds: retry.retentionSeconds,
    deleteAfterSeconds: retry.deleteAfterSeconds,
  };
}

/** enqueue·enqueueMany·스케줄이 같은 재시도·DLQ·결정적 id 옵션으로 작업을 쓰도록 한 곳에서 변환한다. */
export function toPgBossJobOptions(
  queue: QueueDefinition<object>,
  timing: JobTiming,
): Omit<JobInsert, "data"> {
  const { idempotencyKey } = timing;
  return {
    // singleton 정책 큐는 singletonKey가 "동시에 하나만 실행"의 단위라 실행 key를 싣는다.
    // 중복 등록은 결정적 id가 ON CONFLICT로 막아 두 정책 모두 그대로다
    singletonKey: queue.singleActivePerKey === true ? timing.executionKey : idempotencyKey,
    startAfter: timing.startAfter == null ? undefined : instantToDate(timing.startAfter),
    ...toPgBossRetryOptions(queue.retry),
    deadLetter: queue.deadLetter?.queue,
    ...(idempotencyKey && { id: deterministicJobId(queue.name, idempotencyKey) }),
  };
}

export function deterministicJobId(queue: string, idempotencyKey: string): string {
  const bytes = createHash("sha256").update(`${queue}:${idempotencyKey}`).digest().subarray(0, 16);
  // 출시된 예약을 같은 ID로 취소해야 하므로 SHA-256과 기존 버전·variant 비트를 유지한다.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return stringify(bytes);
}
