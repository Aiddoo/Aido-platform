import type { QuotaPerUsePolicy } from "#api/modules/access/quota-charges/access-quota-charges.public";
import type {
  ChargedGeneration,
  ChargedGenerationResult,
} from "#api/modules/ai-assistance/parsed-drafts/ai-assistance-parsed-drafts.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PlanResultReplay } from "./plan-result-replay.port.js";

type PlanCharge =
  | {
      readonly feature: "VOICE_NOTE";
      readonly reason: "voice-note-digest";
      readonly assessPerUse: QuotaPerUsePolicy;
    }
  | { readonly feature: "AI_PARSE"; readonly reason: "quick-plan"; readonly assessPerUse?: never };

export type ChargedPlanRequest<T> = PlanCharge & {
  readonly userId: UserId;
  readonly idempotencyKey: string;
  readonly requestHash: string;
  readonly replay: PlanResultReplay<T>;
  readonly generate: () => Promise<ChargedGeneration<T>>;
  /** 앱이 연결을 끊었는지. 결과를 만든 뒤에 끊겨도 확정하지 않고 환불한다. */
  readonly signal?: AbortSignal;
};

export interface ChargedPlanResult<T> extends ChargedGenerationResult<T> {
  /** 이 요청이 차감을 처음 확정했다. 확정된 결과를 돌려주거나 잃은 결과를 다시 만든 요청은 거짓이다. */
  readonly isFirstCommit: boolean;
}

/** 돈이 드는 계획 생성의 사용량 흐름: 호출 전 예약 → 결과에 따라 확정·환불. 같은 키는 몇 번을 보내도 한 번만 차감한다. */
export abstract class ChargedPlanRunnerPort {
  abstract run<T>(request: ChargedPlanRequest<T>): Promise<ChargedPlanResult<T>>;
}
