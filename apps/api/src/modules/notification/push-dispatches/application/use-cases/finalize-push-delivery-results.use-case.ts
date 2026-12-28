import { partition } from "es-toolkit";

import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import type { PushSendResult } from "../ports/push-channel.port.js";
import type {
  FinalizePushDeliveryResultsInput,
  PushDeliveryFinalizationRepositoryPort,
} from "../ports/push-delivery-finalization.repository.port.js";
import type { RetryablePushProviderTransportError } from "../push-dispatches.errors.js";

interface PushDeliveryResults extends Pick<FinalizePushDeliveryResultsInput, "fence" | "context"> {
  readonly results: readonly PushSendResult[];
}

interface FinalizePushDeliveryResultsDependencies {
  readonly finalization: Pick<PushDeliveryFinalizationRepositoryPort, "finalizeResults">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
}

export class FinalizePushDeliveryResultsUseCase {
  readonly #dependencies: FinalizePushDeliveryResultsDependencies;

  constructor(dependencies: FinalizePushDeliveryResultsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(deliveries: readonly PushDeliveryResults[]): Promise<void> {
    const inputs: FinalizePushDeliveryResultsInput[] = [];
    let retry: RetryablePushProviderTransportError | undefined;
    for (const { fence, context, results } of deliveries) {
      const [settled, [unconfirmed]] = partition(
        results,
        (result) => result.status !== "unconfirmed",
      );
      if (unconfirmed == null) {
        inputs.push({ fence, context, results: settled });
        continue;
      }
      retry ??= unconfirmed.error;
      if (settled.length > 0) {
        inputs.push({ fence, context, results: settled, incomplete: true });
      }
    }

    // 재시도 오류를 트랜잭션 안에서 던지면 이미 받은 ticket도 함께 롤백된다
    if (inputs.length > 0) {
      await this.#dependencies.unitOfWork.run(() =>
        this.#dependencies.finalization.finalizeResults(inputs),
      );
    }
    if (retry != null) {
      throw retry;
    }
  }
}
