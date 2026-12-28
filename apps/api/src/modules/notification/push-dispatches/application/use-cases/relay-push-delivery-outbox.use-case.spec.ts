import { withJobSignal } from "#api/shared/application/job-cancellation";
import { toIsoString } from "#api/shared/domain/time/instant";
import {
  FakePushChannel,
  pushChannelRegistryOf,
} from "#test/doubles/notification/fake-push-channel";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { ImmediateUnitOfWork } from "#test/doubles/platform/immediate-unit-of-work";

import type { PushDeliveryLeaseRepositoryPort } from "../ports/push-delivery-lease.repository.port.js";
import type { PushDeliveryOutboxRepositoryPort } from "../ports/push-delivery-outbox.repository.port.js";
import type {
  PublishPushDeliveryOutboxInput,
  PublishPushDeliveryOutboxUseCase,
} from "./publish-push-delivery-outbox.use-case.js";
import { RelayPushDeliveryOutboxUseCase } from "./relay-push-delivery-outbox.use-case.js";

const NOW = Temporal.Instant.from("2026-08-29T12:00:00.000Z");

// 실행 순서를 한 목록에 남겨 stale 복구가 발행보다 먼저인지 본다
class RecordingRelaySteps
  implements
    Pick<PushDeliveryOutboxRepositoryPort, "recoverStaleProcessing">,
    Pick<PublishPushDeliveryOutboxUseCase, "execute">
{
  readonly steps: string[] = [];
  readonly publishInputs: PublishPushDeliveryOutboxInput[] = [];
  readonly unitOfWork = new ImmediateUnitOfWork();
  staleLeases = 0;
  staleOutboxes = 0;
  afterLeaseRecovery?: () => void;
  publishedPerBatch = 0;

  readonly lifecycle: Pick<PushDeliveryLeaseRepositoryPort, "recoverStaleProcessing"> = {
    recoverStaleProcessing: async (startedBefore, limit) => {
      this.steps.push(`lifecycle-recover:${toIsoString(startedBefore)}`);
      const recovered = Math.min(this.staleLeases, limit);
      this.staleLeases -= recovered;
      this.afterLeaseRecovery?.();
      return recovered;
    },
  };

  async recoverStaleProcessing(lockedBefore: Temporal.Instant, limit: number): Promise<number> {
    this.steps.push(`outbox-recover:${toIsoString(lockedBefore)}`);
    const recovered = Math.min(this.staleOutboxes, limit);
    this.staleOutboxes -= recovered;
    return recovered;
  }

  async execute(input: PublishPushDeliveryOutboxInput): Promise<number> {
    this.steps.push("publish");
    this.publishInputs.push(input);
    return this.publishedPerBatch;
  }
}

function createRelayUseCase(steps: RecordingRelaySteps) {
  return new RelayPushDeliveryOutboxUseCase({
    outbox: steps,
    lease: steps.lifecycle,
    unitOfWork: steps.unitOfWork,
    publishOutbox: steps,
    channels: pushChannelRegistryOf(new FakePushChannel()),
    clock: new FixedClock(NOW),
  });
}

describe("RelayPushDeliveryOutboxUseCase — stale recovery와 relay", () => {
  it("작업 만료 5분에 공급자 전송 여유 10분을 더한 15분 lease로 먼저 복구한 뒤 available batch를 발행한다", async () => {
    // Given
    const steps = new RecordingRelaySteps();
    const useCase = createRelayUseCase(steps);
    const processingStaleBefore = NOW.subtract({ minutes: 15 }).toString({
      fractionalSecondDigits: 3,
    });

    // When
    await useCase.execute();

    // Then
    // 외부 전송 latency를 고려한 15분 lease만 복구한다. PUBLISHED generation은 시간 경과만으로 무효화하지 않는다
    expect(steps.steps).toEqual([
      `lifecycle-recover:${processingStaleBefore}`,
      `outbox-recover:${processingStaleBefore}`,
      "publish",
    ]);
    expect(steps.publishInputs).toEqual([{ kind: "available", limit: 100 }]);
  });

  it("복구는 묶음마다 트랜잭션을 열고 10묶음 뒤에는 남은 발송을 다음 실행에 맡긴다", async () => {
    // Given
    const steps = new RecordingRelaySteps();
    steps.staleLeases = 1001;
    steps.staleOutboxes = 101;
    const useCase = createRelayUseCase(steps);

    // When
    await useCase.execute();

    // Then
    expect(steps.unitOfWork.runCount).toBe(10);
    expect(steps.staleLeases).toBe(1);
    expect(steps.staleOutboxes).toBe(0);
    expect(steps.steps.filter((step) => step.startsWith("outbox-recover:"))).toHaveLength(2);
    expect(steps.publishInputs).toEqual([{ kind: "available", limit: 100 }]);
  });

  it("취소된 작업은 복구 트랜잭션을 열지 않는다", async () => {
    // Given
    const steps = new RecordingRelaySteps();
    const useCase = createRelayUseCase(steps);
    const signal = AbortSignal.abort();

    // When
    const result = withJobSignal(signal, () => useCase.execute());

    // Then
    await expect(result).rejects.toBe(signal.reason);
    expect(steps.unitOfWork.runCount).toBe(0);
    expect(steps.steps).toEqual([]);
  });

  it("발송 복구 중 작업이 취소되면 아웃박스 복구와 발행을 시작하지 않는다", async () => {
    // Given
    const steps = new RecordingRelaySteps();
    const controller = new AbortController();
    steps.staleLeases = 101;
    steps.staleOutboxes = 1;
    steps.afterLeaseRecovery = () => controller.abort();
    const useCase = createRelayUseCase(steps);

    // When
    const result = withJobSignal(controller.signal, () => useCase.execute());

    // Then
    await expect(result).rejects.toBe(controller.signal.reason);
    expect(steps.unitOfWork.runCount).toBe(1);
    expect(steps.staleOutboxes).toBe(1);
    expect(steps.publishInputs).toEqual([]);
  });

  it("항상 가득 찬 backlog도 trigger당 최대 10개 batch로 제한한다", async () => {
    // Given
    const steps = new RecordingRelaySteps();
    steps.publishedPerBatch = 100;
    const useCase = createRelayUseCase(steps);

    // When
    await useCase.execute();

    // Then
    // 한 worker가 queue를 독점하지 않도록 1,000개에서 양보
    expect(steps.publishInputs).toHaveLength(10);
  });
});
