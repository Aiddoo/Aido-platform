import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { LRUCache } from "lru-cache";

import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";

import { DedupProviderPort } from "../dedup-provider.port.js";

// 종류·날짜 키 하나에 여러 수신자가 쌓인다. 밀려난 수신자는 알림 이력에서 일괄 확인한다.
export const DEDUP_MAX_MEMBERS = 20_000;

@Injectable()
export class InMemoryDedupAdapter
  extends DedupProviderPort
  implements OnModuleInit, OnApplicationShutdown
{
  readonly #logger = new Logger(InMemoryDedupAdapter.name);
  #sets: LRUCache<string, Set<string>> | null = new LRUCache<string, Set<string>>({
    maxSize: DEDUP_MAX_MEMBERS,
    sizeCalculation: (members) => members.size,
    // 만료를 Date.now로 재서 테스트의 가짜 시계(setSystemTime)를 그대로 따른다
    perf: { now: () => Date.now() },
    ttlResolution: 0,
  });

  onModuleInit(): void {
    this.#logger.warn({ event: PlatformLogEvent.DEDUP_SINGLE_INSTANCE, provider: "memory" });
  }

  // beforeApplicationShutdown에서 마지막 worker가 수신자 기록을 다 쓴 뒤에만 비운다.
  onApplicationShutdown(): void {
    this.#sets = null;
  }

  async filterMembers(setKey: string, members: string[]): Promise<Set<string>> {
    const set = this.#sets?.get(setKey);
    if (!set) {
      return new Set();
    }
    return new Set(members.filter((member) => set.has(member)));
  }

  async addMembers(setKey: string, members: string[], ttlMs: number): Promise<void> {
    if (members.length === 0 || this.#sets == null) {
      return;
    }

    const set = this.#sets.get(setKey) ?? new Set<string>();
    for (const member of members) {
      set.add(member);
    }
    // 다시 넣어 Redis PEXPIRE처럼 TTL을 지금부터 새로 잰다
    this.#sets.set(setKey, set, { ttl: ttlMs });
  }
}
