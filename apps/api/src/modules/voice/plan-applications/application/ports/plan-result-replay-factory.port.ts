import type { z } from "zod";

import type { PlanResultReplay } from "./plan-result-replay.port.js";

export interface PlanResultReplayOptions<TResult> {
  readonly namespace: string;
  readonly schema: z.ZodType<TResult>;
  readonly ttlMs: number;
  /** 이 흐름만의 상한. 결과가 몰려도 다른 흐름의 결과를 밀어내지 않는다. */
  readonly maxItems: number;
}

/** 흐름마다 재생 저장소를 따로 만든다. 다시 보내는 때가 흐름마다 달라 보관 시간과 개수를 흐름이 정한다. */
export abstract class PlanResultReplayFactoryPort {
  abstract forNamespace<TResult>(
    options: PlanResultReplayOptions<TResult>,
  ): PlanResultReplay<TResult>;
}
