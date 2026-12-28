import pMemoize from "p-memoize";
import type { UpdateQueueOptions } from "pg-boss";

import type { JobRetryPolicy } from "#api/shared/application/ports/job-queue.port";

import type { PgBossQueueOptions } from "./pg-boss-client.js";
import { toPgBossRetryOptions } from "./pg-boss-job-options.js";

interface QueueProvisioningClient {
  createQueue(name: string, options?: PgBossQueueOptions): Promise<void>;
  updateQueue(name: string, options: UpdateQueueOptions): Promise<void>;
}

/** 큐에 맞출 정책. DLQ를 원래 큐 쪽에서 만들 때는 대기 경고 기준을 비워 DLQ 자신의 정의 값을 덮지 않는다 */
export interface PgBossQueueSettings {
  readonly retry: JobRetryPolicy;
  readonly backlogWarningSize?: number;
  readonly notify?: boolean;
  // 같은 singletonKey의 활성 작업을 하나로 둔다. pg-boss는 큐를 만들 때만 정책을 정한다
  readonly singleActivePerKey?: boolean;
}

// 프로세스마다 큐를 한 번만 만들고 정책을 한 번만 맞춰 enqueue마다 pg-boss 왕복이 생기지 않게 한다
export class PgBossQueueProvisioner {
  readonly #boss: QueueProvisioningClient;
  readonly #createQueue = pMemoize((queue: string, settings?: PgBossQueueSettings) =>
    this.#boss.createQueue(queue, settings ? toPgBossQueueCreationOptions(settings) : undefined),
  );

  // 이미 만들어진 DLQ도 배포 순서와 관계없이 정책을 맞춘다. 경고 기준이 없는 호출은 기존 값을 유지한다.
  readonly #applyPolicy = pMemoize(
    (queue: string, settings: PgBossQueueSettings) =>
      this.#boss.updateQueue(queue, toPgBossQueueOptions(settings)),
    { cacheKey: JSON.stringify },
  );

  constructor(boss: QueueProvisioningClient) {
    this.#boss = boss;
  }

  async ensure(queue: string, settings?: PgBossQueueSettings): Promise<void> {
    await this.#createQueue(queue, settings);
    if (settings) {
      await this.#applyPolicy(queue, settings);
    }
  }
}

function toPgBossQueueCreationOptions(settings: PgBossQueueSettings): PgBossQueueOptions {
  return {
    ...toPgBossQueueOptions(settings),
    ...(settings.singleActivePerKey === true && { policy: "singleton" }),
  };
}

// updateQueue는 정책을 받지 않아 재시도·보관·경고 기준만 맞춘다
type QueueRetentionOptions = Pick<
  PgBossQueueOptions,
  | "retryLimit"
  | "retryDelay"
  | "retryBackoff"
  | "expireInSeconds"
  | "retentionSeconds"
  | "deleteAfterSeconds"
  | "warningQueueSize"
  | "notify"
>;

function toPgBossQueueOptions({
  retry,
  backlogWarningSize,
  notify,
}: PgBossQueueSettings): QueueRetentionOptions {
  return {
    ...toPgBossRetryOptions(retry),
    ...(notify != null && { notify }),
    ...(backlogWarningSize != null && { warningQueueSize: backlogWarningSize }),
  };
}
