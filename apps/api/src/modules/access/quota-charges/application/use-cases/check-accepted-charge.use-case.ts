import { PLAN_CATALOG } from "@aido/api/vocabulary";

import type { QuotaChargeRepositoryPort } from "../ports/quota-charge.repository.port.js";
import type { AcceptedChargeQuery } from "../ports/quota-ledger.port.js";

export interface CheckAcceptedChargeDependencies {
  readonly quotaChargeRepository: Pick<QuotaChargeRepositoryPort, "findByIdempotencyKey">;
}

/** 같은 요청이 이미 받아들여졌는지 읽기만 한다. 차감·이어받기 판단은 예약(ReserveQuotaUseCase)이 잠금 안에서 한다. */
export class CheckAcceptedChargeUseCase {
  readonly #dependencies: CheckAcceptedChargeDependencies;

  constructor(dependencies: CheckAcceptedChargeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: AcceptedChargeQuery): Promise<boolean> {
    const charge = await this.#dependencies.quotaChargeRepository.findByIdempotencyKey({
      userId: query.userId,
      meter: PLAN_CATALOG[query.feature].meter,
      idempotencyKey: query.idempotencyKey,
    });
    return charge?.isAcceptedRequest(query) ?? false;
  }
}
