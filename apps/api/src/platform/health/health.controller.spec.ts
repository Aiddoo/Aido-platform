import { TerminusModule } from "@nestjs/terminus";
import { Test } from "@nestjs/testing";

import { appConfig } from "#api/platform/config/app.config";

import { HealthController } from "./health.controller.js";
import { DatabaseHealthIndicator } from "./indicators/database.health.js";
import { JobQueueHealthIndicator } from "./indicators/job-queue.health.js";
import { OutboundHealthIndicator } from "./indicators/outbound.health.js";
import { RuntimeStatsHealthIndicator } from "./indicators/runtime-stats.health.js";

const upIndicator = { isHealthy: (key: string) => ({ [key]: { status: "up" } }) };

async function createController(
  instanceId: string | undefined,
  exposeHealthDetails = true,
  detailIndicator = upIndicator,
  databaseIndicator = upIndicator,
): Promise<HealthController> {
  const module = await Test.createTestingModule({
    imports: [TerminusModule],
    controllers: [HealthController],
    providers: [
      { provide: DatabaseHealthIndicator, useValue: databaseIndicator },
      { provide: JobQueueHealthIndicator, useValue: detailIndicator },
      { provide: OutboundHealthIndicator, useValue: detailIndicator },
      { provide: RuntimeStatsHealthIndicator, useValue: detailIndicator },
      { provide: appConfig.KEY, useValue: { instanceId, exposeHealthDetails } },
    ],
  }).compile();
  return module.get(HealthController);
}

describe("HealthController — 헬스 체크 컨트롤러", () => {
  it("INSTANCE_ID가 있으면 지표 결과에 그 식별자를 붙인다", async () => {
    // Given
    const controller = await createController("api-1");

    // When
    const result = await controller.check();

    // Then
    expect(result).toMatchObject({
      status: "ok",
      details: { database: { status: "up" }, queues: { status: "up" } },
      instanceId: "api-1",
    });
  });

  it("INSTANCE_ID가 없으면 기동 때 정한 8자 식별자를 요청마다 같게 붙인다", async () => {
    // Given
    const controller = await createController(undefined);

    // When
    const [first, second] = [await controller.check(), await controller.check()];

    // Then
    expect(first).toMatchObject({ instanceId: expect.stringMatching(/^[0-9a-f]{8}$/) });
    expect(second).toEqual(first);
  });

  it("운영은 큐·런타임 상세와 식별자 없이 전체 상태만 공개한다", async () => {
    // Given
    const controller = await createController("api-1", false, {
      isHealthy() {
        throw new Error("운영 상태 확인에서 상세 지표를 불렀습니다");
      },
    });

    // When
    const result = await controller.check();

    // Then
    expect(result).toEqual({ status: "ok" });
  });

  it("운영도 DB가 준비되지 않으면 503으로 응답한다", async () => {
    // Given
    const controller = await createController("api-1", false, upIndicator, {
      isHealthy: (key) => ({ [key]: { status: "down" } }),
    });

    // When
    const result = controller.check();

    // Then
    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
