import { ErrorCode } from "@aido/api/errors";
import { PLAN_CATALOG, type SupportedLocale } from "@aido/api/vocabulary";
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { AiDataSharingConsentGuard } from "#api/modules/ai-assistance/parsed-drafts/ai-assistance-parsed-drafts-http.public";
import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { ClientAbortSignal } from "#api/platform/http/decorators/client-abort-signal.decorator";
import { IdempotencyKey } from "#api/platform/http/decorators/idempotency-key.decorator";
import { Locale } from "#api/platform/http/decorators/locale.decorator";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { AppVersion } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiIdempotencyKeyHeader } from "#api/platform/http/swagger/decorators/api-header.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { CreateQuickPlanUseCase } from "../../../application/use-cases/create-quick-plan.use-case.js";
import { ApiPlanningLocaleHeaders } from "../decorators/plan-request.decorator.js";
import { PlanApplicationRateLimits } from "../plan-applications.rate-limits.js";
import { toQuickPlanResponse } from "./action-plan-response.mapper.js";
import { QuickPlanRequestDto, QuickPlanResponseDto } from "./action-plan.dto.js";

@ApiTags(SWAGGER_TAGS.VOICE)
@ApiBearerAuth()
@Controller({ path: "quick-plans", version: API_VERSION.V1 })
export class QuickPlanController {
  readonly #createQuickPlan: CreateQuickPlanUseCase;

  constructor(createQuickPlan: CreateQuickPlanUseCase) {
    this.#createQuickPlan = createQuickPlan;
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AiDataSharingConsentGuard)
  @RateLimit(PlanApplicationRateLimits.createQuickPlan)
  @ApiIdempotencyKeyHeader()
  @ApiPlanningLocaleHeaders()
  @ApiDoc({
    summary: "짧은 말·글을 실행 계획으로 정리",
    operationId: "createQuickPlan",
    description: `기기가 전사한 말이나 적은 글을 할 일·메모 계획으로 정리합니다. 저장하지 않으며 사용자가 확인한 행동만 \`POST /v1/action-plans/apply\`로 저장합니다.

## 🚫 사용량
AI 할 일 만들기(글·말·메모 공통): 무료 월 ${PLAN_CATALOG.AI_PARSE.free}회, 프리미엄 넉넉하게(월 ${PLAN_CATALOG.AI_PARSE.fairUse.premium.toLocaleString("ko-KR")}회까지). 할 일을 찾지 못하거나 실패하면 차감하지 않습니다(\`charged\`).

## 🔁 재시도
같은 \`Idempotency-Key\`는 한 번만 차감합니다. 처리 중이면 AI_1314, 결과를 잃었으면 추가 차감 없이 다시 만들고, 내용이 다르면 AI_1318입니다.`,
  })
  @ApiSuccessResponse({ type: QuickPlanResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1316 })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1311 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1314 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1302 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1318 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1303 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1310 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1301 })
  async create(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: QuickPlanRequestDto }) dto: QuickPlanRequestDto,
    @IdempotencyKey() idempotencyKey: string,
    @Timezone({ preserveIfMissing: true }) timezone: string | undefined,
    @Locale() requestedLocale: SupportedLocale | null,
    @AppVersion() appVersion: string | undefined,
    @ClientAbortSignal() signal: AbortSignal,
  ): Promise<QuickPlanResponseDto> {
    const created = await this.#createQuickPlan.execute({
      userId: user.userId,
      text: dto.text,
      source: dto.source,
      idempotencyKey,
      timezone,
      requestedLocale,
      spokenAt: dto.spokenAt == null ? null : Temporal.Instant.from(dto.spokenAt),
      appVersion,
      signal,
    });
    return toQuickPlanResponse(created);
  }
}
