import type { QuotaLedgerPort } from "#api/modules/access/quota-charges/access-quota-charges.public";
import type {
  ChargedGeneration,
  ChargedGenerationPort,
} from "#api/modules/ai-assistance/parsed-drafts/ai-assistance-parsed-drafts.public";

import {
  type ChargedPlanRequest,
  type ChargedPlanResult,
  ChargedPlanRunnerPort,
} from "../../application/ports/charged-plan-runner.port.js";

interface QuotaChargedPlanRunnerDependencies {
  readonly quota: Pick<QuotaLedgerPort, "reserve" | "reopen">;
  readonly chargedGeneration: Pick<ChargedGenerationPort, "settle" | "readFeatureQuota">;
}

/** access 사용량 원장에 Idempotency-Key로 예약하고, 앞선 시도의 결과가 남아 있으면 다시 만들지 않고 돌려준다. */
export class QuotaChargedPlanRunnerAdapter implements ChargedPlanRunnerPort {
  readonly #dependencies: QuotaChargedPlanRunnerDependencies;

  constructor(dependencies: QuotaChargedPlanRunnerDependencies) {
    this.#dependencies = dependencies;
  }

  async run<T>(request: ChargedPlanRequest<T>): Promise<ChargedPlanResult<T>> {
    const { quota, chargedGeneration } = this.#dependencies;
    const { userId, feature, idempotencyKey, reason, requestHash, replay } = request;
    const reservation = await quota.reserve({
      userId,
      feature,
      idempotencyKey,
      requestHash,
      reason,
      assessPerUse: request.assessPerUse,
    });
    if (reservation.isAlreadyCommitted) {
      const result = await replay.find(userId, idempotencyKey);
      if (result != null) {
        return {
          result,
          charged: true,
          isFirstCommit: false,
          featureQuota: await chargedGeneration.readFeatureQuota({ userId, feature, task: reason }),
        };
      }
    }

    const canReuseResult = !reservation.isAlreadyCommitted && reservation.attempt > 1;
    const settled = await chargedGeneration.settle<T>({
      // 확정했는데 결과를 잃었으면(재시작·보관 시간 경과) 추가 차감 없이 같은 행에서 다시 만든다.
      reservation: reservation.isAlreadyCommitted ? await quota.reopen(reservation) : reservation,
      userId,
      feature,
      task: reason,
      signal: request.signal,
      generate: () => this.#generateOrReuse(request, { canReuseResult }),
    });
    return { ...settled, isFirstCommit: !reservation.isAlreadyCommitted && settled.charged };
  }

  async #generateOrReuse<T>(
    request: ChargedPlanRequest<T>,
    { canReuseResult }: { readonly canReuseResult: boolean },
  ): Promise<ChargedGeneration<T>> {
    const { replay, userId, idempotencyKey } = request;
    if (canReuseResult) {
      const remembered = await replay.find(userId, idempotencyKey);
      if (remembered != null) {
        return { result: remembered, outcome: "CHARGE" };
      }
    }

    const generated = await request.generate();
    if (generated.outcome === "CHARGE") {
      // 확정 직전에 저장해야 응답을 잃어도 새로 생성하지 않는다. 저장 실패도 예약을 환불한다.
      await replay.save(userId, idempotencyKey, generated.result);
    }
    return generated;
  }
}
