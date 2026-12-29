import { randomUUID } from "node:crypto";

import { Controller, Get, Inject, VERSION_NEUTRAL } from "@nestjs/common";
import { ApiResponse, ApiTags, type SchemaObject } from "@nestjs/swagger";
import type { HealthCheckResult } from "@nestjs/terminus";
import { HealthCheck, HealthCheckService } from "@nestjs/terminus";
import { SkipThrottle } from "@nestjs/throttler";

import { Public } from "#api/modules/identity/sessions/identity-sessions-http.public";
import { appConfig, type AppSettings } from "#api/platform/config/app.config";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";

import { DatabaseHealthIndicator } from "./indicators/database.health.js";
import { JobQueueHealthIndicator } from "./indicators/job-queue.health.js";
import { OutboundHealthIndicator } from "./indicators/outbound.health.js";
import { RuntimeStatsHealthIndicator } from "./indicators/runtime-stats.health.js";

function describeHealthResponse(status: "ok" | "error"): SchemaObject {
  const indicator: SchemaObject = {
    type: "object",
    additionalProperties: true,
    properties: { status: { type: "string" } },
    required: ["status"],
  };
  return {
    type: "object",
    properties: {
      status: { type: "string", example: status },
      info: { type: "object", additionalProperties: indicator, nullable: true },
      error: { type: "object", additionalProperties: indicator, nullable: true },
      details: { type: "object", additionalProperties: indicator },
    },
  };
}

@ApiTags(SWAGGER_TAGS.COMMON_HEALTH)
@SkipThrottle()
@Controller({ path: "health", version: VERSION_NEUTRAL })
export class HealthController {
  readonly #instanceId: string;
  readonly #exposeDetails: boolean;
  readonly #health: HealthCheckService;
  readonly #databaseHealth: DatabaseHealthIndicator;
  readonly #jobQueueHealth: JobQueueHealthIndicator;
  readonly #outboundHealth: OutboundHealthIndicator;
  readonly #runtimeStatsHealth: RuntimeStatsHealthIndicator;

  constructor(
    health: HealthCheckService,
    databaseHealth: DatabaseHealthIndicator,
    jobQueueHealth: JobQueueHealthIndicator,
    outboundHealth: OutboundHealthIndicator,
    runtimeStatsHealth: RuntimeStatsHealthIndicator,
    @Inject(appConfig.KEY) app: Pick<AppSettings, "instanceId" | "exposeHealthDetails">,
  ) {
    this.#health = health;
    this.#databaseHealth = databaseHealth;
    this.#jobQueueHealth = jobQueueHealth;
    this.#outboundHealth = outboundHealth;
    this.#runtimeStatsHealth = runtimeStatsHealth;
    this.#instanceId = app.instanceId ?? randomUUID().slice(0, 8);
    this.#exposeDetails = app.exposeHealthDetails;
  }

  @Get()
  @Public()
  @HealthCheck({ swaggerDocumentation: false })
  @ApiDoc({
    summary: "서버 상태 확인",
    operationId: "healthCheck",
    description: `
## 🏥 헬스 체크

서버 및 외부 서비스 연결 상태를 확인합니다.

### 체크 항목
| 항목 | 설명 |
|------|------|
| \`database\` | PostgreSQL 데이터베이스 연결 상태 |
| \`queues\` | 선택된 영속 작업 backend의 큐 상태와 잡 카운트 |

### 응답 상태
- \`up\`: 정상 동작 중
- \`down\`: 서비스 이상

> \`queues\`는 작업 backend 장애 시에도 \`up\`을 유지하고 \`degraded: true\`를
> 덧붙입니다. 상태 조회 실패나 시간 초과의 \`reason\`은 \`job_runtime_health_timeout\`입니다.
> 큐 장애는 프로세스 재시작으로 해결되지 않으므로 503을 만들지 않습니다.
> 모니터링 알람은 \`degraded\` 필드를 기준으로 합니다.

### 사용 예시
\`\`\`bash
curl https://api.aido.com/health
\`\`\`

### 모니터링
- 주기적인 헬스 체크로 서비스 가용성 모니터링
- 503 응답 시 즉시 알림 트리거
		`,
    includeCommonErrors: false,
  })
  @ApiResponse({
    status: 200,
    description: "서버가 정상 동작 중입니다.",
    schema: {
      ...describeHealthResponse("ok"),
      example: {
        status: "ok",
        info: {
          database: { status: "up" },
          queues: { status: "up" },
        },
        error: {},
        details: {
          database: { status: "up" },
          queues: { status: "up" },
        },
      },
    },
  })
  @ApiResponse({
    status: 503,
    description: "서버에 문제가 발생했습니다.",
    schema: {
      ...describeHealthResponse("error"),
      example: {
        status: "error",
        info: { queues: { status: "up" } },
        error: { database: { status: "down", message: "Connection refused" } },
        details: {
          database: { status: "down", message: "Connection refused" },
          queues: { status: "up" },
        },
      },
    },
  })
  async check(): Promise<
    Pick<HealthCheckResult, "status"> | (HealthCheckResult & { instanceId: string })
  > {
    const database = () => this.#databaseHealth.isHealthy("database");
    // 준비 상태는 DB만 결정한다. 상세를 공개하지 않을 때 큐 통계를 읽어 응답을 늦추지 않는다.
    if (!this.#exposeDetails) {
      const { status } = await this.#health.check([database]);
      return { status };
    }
    const result = await this.#health.check([
      database,
      () => this.#jobQueueHealth.isHealthy("queues"),
      () => this.#outboundHealth.isHealthy("outbound"),
      () => this.#runtimeStatsHealth.isHealthy("runtime"),
    ]);
    return { ...result, instanceId: this.#instanceId };
  }
}
