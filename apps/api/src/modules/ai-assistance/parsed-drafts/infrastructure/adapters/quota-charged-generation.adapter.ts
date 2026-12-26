import type { MeteredFeatureKey } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type {
  MeteredFeatureQuotaReadModel,
  QuotaLedgerPort,
  QuotaReservationReadModel,
} from "#api/modules/access/quota-charges/access-quota-charges.public";
import { ApplicationException } from "#api/shared/application/application.exception";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { AiGenerationLogEvent } from "../../../ai-generations/application/ai-generations.log-events.js";
import type { AiTaskId } from "../../../ai-generations/application/ports/ai-generator.port.js";
import {
  chargeUnconfirmed,
  emptyGeneration,
  requestAbandoned,
} from "../../application/parsed-drafts.errors.js";
import {
  type ChargedGeneration,
  type ChargedGenerationResult,
  ChargedGenerationPort,
  type SettleChargedGenerationInput,
} from "../../application/ports/charged-generation.port.js";

interface QuotaChargedGenerationDependencies {
  readonly quota: Pick<QuotaLedgerPort, "commit" | "refund" | "read">;
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

function withoutChargedClaim(error: unknown): unknown {
  return error instanceof ApplicationException ? chargeUnconfirmed(error) : error;
}

/** access의 사용량 원장(QuotaLedger)으로 AI 생성의 예약을 확정·환불한다. 그 예약은 정리 잡이 돌려준다. */
export class QuotaChargedGenerationAdapter extends ChargedGenerationPort {
  readonly #dependencies: QuotaChargedGenerationDependencies;

  constructor(dependencies: QuotaChargedGenerationDependencies) {
    super();
    this.#dependencies = dependencies;
  }

  async settle<T>(input: SettleChargedGenerationInput<T>): Promise<ChargedGenerationResult<T>> {
    const { quota } = this.#dependencies;
    const { reservation, beforeCommit, signal } = input;
    const { result, outcome } = await this.#generateOrRefund(input);
    return match(outcome)
      .with("EMPTY", async () => {
        const refunded = await quota.refund(reservation, "NO_ACTION");
        const empty = emptyGeneration();
        throw refunded ? empty : withoutChargedClaim(empty);
      })
      .with("NO_ACTION", async () => {
        const refunded = await quota.refund(reservation, "NO_ACTION");
        return { result, charged: !refunded, featureQuota: await this.readFeatureQuota(input) };
      })
      .with("CHARGE", async () => {
        await beforeCommit?.(result);
        if (signal?.aborted) {
          const refunded = await quota.refund(reservation, "FAILED");
          const abandoned = requestAbandoned(signal.reason);
          throw refunded ? abandoned : withoutChargedClaim(abandoned);
        }
        return {
          result,
          charged: await this.commit(input),
          featureQuota: await this.readFeatureQuota(input),
        };
      })
      .exhaustive();
  }

  async commit(input: {
    readonly reservation: QuotaReservationReadModel;
    readonly task: AiTaskId;
  }): Promise<boolean> {
    const committed = await this.#dependencies.quota.commit(input.reservation);
    if (!committed) {
      this.#dependencies.logger.warn({
        event: AiGenerationLogEvent.COMMIT_MISSED,
        task: input.task,
        chargeId: input.reservation.chargeId.value,
      });
    }
    return committed;
  }

  async readFeatureQuota(input: {
    readonly userId: UserId;
    readonly feature: MeteredFeatureKey;
    readonly task: AiTaskId;
  }): Promise<MeteredFeatureQuotaReadModel | null> {
    try {
      return await this.#dependencies.quota.read(input.userId, input.feature);
    } catch (error) {
      this.#dependencies.logger.warn({
        event: AiGenerationLogEvent.QUOTA_READ_FAILED,
        feature: input.feature,
        task: input.task,
        errorType: toErrorType(error),
      });
      return null;
    }
  }

  async #generateOrRefund<T>({
    reservation,
    generate,
  }: SettleChargedGenerationInput<T>): Promise<ChargedGeneration<T>> {
    try {
      return await generate();
    } catch (error) {
      const refunded = await this.#dependencies.quota.refund(reservation, "FAILED");
      throw refunded ? error : withoutChargedClaim(error);
    }
  }
}
