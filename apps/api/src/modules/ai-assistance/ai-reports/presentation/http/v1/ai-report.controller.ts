import { ErrorCode } from "@aido/api/errors";
import { AI_REPORT_PAGE_SIZE, type SupportedLocale } from "@aido/api/vocabulary";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { Locale } from "#api/platform/http/decorators/locale.decorator";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { AppVersion } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import {
  ApiErrorResponse,
  ApiThrottledError,
} from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiAppVersionHeader } from "#api/platform/http/swagger/decorators/api-header.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { AiDataSharingConsentGuard } from "../../../../parsed-drafts/ai-assistance-parsed-drafts-http.public.js";
import { CreateFirstReportUseCase } from "../../../application/use-cases/create-first-report.use-case.js";
import { GetReportByIdUseCase } from "../../../application/use-cases/get-report-by-id.use-case.js";
import { GetReportStatusUseCase } from "../../../application/use-cases/get-report-status.use-case.js";
import { ListReportsUseCase } from "../../../application/use-cases/list-reports.use-case.js";
import { AiReportRateLimits } from "../ai-reports.rate-limits.js";
import {
  toAiReportListResponse,
  toAiReportResponse,
  toReportStatusResponse,
} from "./ai-report-response.mapper.js";
import {
  AiReportIdParamDto,
  AiReportListResponseDto,
  AiReportResponseDto,
  GetAiReportsQueryDto,
  ReportStatusResponseDto,
} from "./ai-report.dto.js";

const REPORT_STATUS_DESCRIPTION = `다음 주간/월간 리포트 도착 시각과 최신 리포트를 줍니다.

- \`nextWeeklyAt\`은 사용자 시간대의 다음 월요일 11:30, \`nextMonthlyAt\`은 다음 달 1일 11:30입니다. 이 시각에 리포트 푸시가 갑니다.
- 리포트는 월요일(월간은 1일) 00:00~05:59(사용자 시간대) 사이에 직전 주(월~일)·전월 기록으로 만들어집니다. 시간대는 \`X-Timezone\`, 없으면 저장된 사용자 시간대입니다.
- \`daysUntilWeekly\`·\`daysUntilMonthly\`는 사용자 달력 날짜 기준 남은 일수입니다.
- \`latestWeekly\`·\`latestMonthly\`가 null이면 아직 만들어진 리포트가 없습니다.
- 할 일이 없던 주·월에도 리포트가 만들어지며 \`hasActivity\`가 false입니다.
- 같은 기간의 리포트는 한 번만 만들어집니다.
- \`firstReport\`는 무료 첫 리포트입니다. 저장된 리포트가 있으면 \`USED\`이고 \`reportId\`는 가장 이른 리포트입니다. 없으면 지난주에 할 일이 있을 때 \`AVAILABLE\`, 없을 때 \`NO_ACTIVITY\`입니다.
- 프리미엄이 아니어도 \`X-App-Version\` 2.0.0 이상이면 200이고 \`latestWeekly\`·\`latestMonthly\`는 null입니다. 그보다 낮거나 헤더가 없으면 AI_1308입니다.`;

const FIRST_REPORT_DESCRIPTION = `지난주(월~일) 기록으로 첫 리포트를 만들어 바로 줍니다. 요금제와 상관없이 계정에 한 번입니다.

- 이미 리포트가 있으면 새로 만들지 않고 가장 이른 리포트를 줍니다. 두 번 눌러도 같은 리포트입니다.
- 지난주의 기준은 \`X-Timezone\`, 글의 언어는 \`Accept-Language\`이고 없으면 저장된 사용자 설정입니다.
- 실패하면 아무것도 저장하지 않아 다시 만들 수 있습니다. 지난주에 할 일이 없으면 AI_1319, AI 데이터 처리 동의가 없으면 AI_1311입니다.
- \`X-App-Version\`이 2.0.0보다 낮거나 없으면 AI_1308입니다.
- 사용자당 1분에 ${AiReportRateLimits.createFirst.limitPerMinute}회, 하루 ${AiReportRateLimits.createFirst.limitPerDay}회까지입니다.`;

const REPORT_LIST_DESCRIPTION = `주간/월간 AI 리포트를 최신순으로 줍니다.

- \`type\`을 생략하면 주간과 월간을 함께 줍니다.
- **페이지네이션**: 커서 기반. \`pagination.nextCursor\`를 다음 요청의 \`cursor\`에 전달합니다. 생략하면 최신부터 줍니다.
- \`limit\`은 1~${AI_REPORT_PAGE_SIZE.MAX}, 기본 ${AI_REPORT_PAGE_SIZE.DEFAULT}입니다.
- 리포트가 없으면 \`reports\`는 빈 배열입니다.`;

const REPORT_DETAIL_DESCRIPTION = `리포트 하나의 통계와 AI 요약·팁을 줍니다.

- 프리미엄이 아니면 가장 이른 리포트 하나만 열립니다(\`X-App-Version\` 2.0.0 이상). 그 밖에는 AI_1308입니다.
- \`periodLabel\`은 리포트 언어에 맞춘 기간 이름입니다. 주간은 "11월 2주차", 올해가 아닌 주는 "2025년 12월 1주차", 월간은 "2026년 3월"처럼 옵니다.
- \`categoryBreakdown\`의 지운 카테고리는 리포트 언어의 "기타"(영어 "Other")로 묶입니다. \`icon\`은 리포트를 만들 때의 카테고리 그림이고, 고르지 않았거나 지운 카테고리와 2.0.0 전에 만든 리포트는 null입니다.
- \`aiSummary\`·\`aiTips\`는 리포트를 만든 시점의 언어로 저장된 글입니다.
- \`dailyCompletions\`는 기간 첫날부터 마지막 날까지 날마다 할 일 수와 끝낸 수(빈 날은 0)입니다. 1.16.0 전에 만든 리포트는 null입니다.
- \`aiContentSource\`가 \`AI\`면 모델이 쓴 글이고, \`TEMPLATE\`이면 AI 없이 통계로 채운 글이거나 출처를 남기기 전(2026-10-25 전)에 만든 리포트입니다.`;

/** 리포트 조회와 첫 리포트 만들기 HTTP 진입점. */
@ApiTags(SWAGGER_TAGS.AI)
@ApiBearerAuth()
@Controller({ path: "ai/reports", version: API_VERSION.V1 })
export class AiReportController {
  readonly #getReportStatusUseCase: GetReportStatusUseCase;
  readonly #getReportsUseCase: ListReportsUseCase;
  readonly #getReportByIdUseCase: GetReportByIdUseCase;
  readonly #createFirstReportUseCase: CreateFirstReportUseCase;

  constructor(
    getReportStatusUseCase: GetReportStatusUseCase,
    getReportsUseCase: ListReportsUseCase,
    getReportByIdUseCase: GetReportByIdUseCase,
    createFirstReportUseCase: CreateFirstReportUseCase,
  ) {
    this.#getReportStatusUseCase = getReportStatusUseCase;
    this.#getReportsUseCase = getReportsUseCase;
    this.#getReportByIdUseCase = getReportByIdUseCase;
    this.#createFirstReportUseCase = createFirstReportUseCase;
  }

  @Get("status")
  @ApiDoc({
    summary: "AI 리포트 상태 조회",
    operationId: "getAiReportStatus",
    description: REPORT_STATUS_DESCRIPTION,
  })
  @ApiSuccessResponse({ type: ReportStatusResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1308 })
  async getStatus(
    @CurrentUser() user: CurrentUserPayload,
    @Timezone({ preserveIfMissing: true }) tz: string | undefined,
    @AppVersion() appVersion: string | undefined,
  ): Promise<ReportStatusResponseDto> {
    const status = await this.#getReportStatusUseCase.execute({
      userId: user.userId,
      timezone: tz,
      appVersion,
    });

    return { status: toReportStatusResponse(status) };
  }

  @Post("first")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AiDataSharingConsentGuard)
  @RateLimit(AiReportRateLimits.createFirst)
  @ApiAppVersionHeader("설치된 앱 버전. 2.0.0보다 낮거나 없으면 AI_1308입니다.")
  @ApiDoc({
    summary: "첫 AI 리포트 만들기",
    operationId: "createFirstAiReport",
    description: FIRST_REPORT_DESCRIPTION,
  })
  @ApiSuccessResponse({ type: AiReportResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1308 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1311 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1319 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1301 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1302 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1310 })
  @ApiThrottledError()
  async createFirstReport(
    @CurrentUser() user: CurrentUserPayload,
    @Timezone({ preserveIfMissing: true }) timezone: string | undefined,
    @Locale() requestedLocale: SupportedLocale | null,
    @AppVersion() appVersion: string | undefined,
  ): Promise<AiReportResponseDto> {
    const { report, localToday } = await this.#createFirstReportUseCase.execute({
      userId: user.userId,
      timezone,
      requestedLocale,
      appVersion,
    });

    return { report: toAiReportResponse(report, localToday) };
  }

  @Get()
  @ApiDoc({
    summary: "AI 리포트 목록 조회",
    operationId: "getAiReports",
    description: REPORT_LIST_DESCRIPTION,
  })
  @ApiSuccessResponse({ type: AiReportListResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1308 })
  async getReports(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: GetAiReportsQueryDto }) query: GetAiReportsQueryDto,
  ): Promise<AiReportListResponseDto> {
    const list = await this.#getReportsUseCase.execute({
      userId: user.userId,
      type: query.type,
      cursor: query.cursor,
      limit: query.limit,
    });

    return toAiReportListResponse(list);
  }

  @Get(":id")
  @ApiDoc({
    summary: "AI 리포트 상세 조회",
    operationId: "getAiReportById",
    description: REPORT_DETAIL_DESCRIPTION,
  })
  @ApiSuccessResponse({ type: AiReportResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1308 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1304 })
  async getReport(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: AiReportIdParamDto }) params: AiReportIdParamDto,
    @AppVersion() appVersion: string | undefined,
  ): Promise<AiReportResponseDto> {
    const { report, localToday } = await this.#getReportByIdUseCase.execute({
      userId: user.userId,
      reportId: params.id,
      appVersion,
    });

    return { report: toAiReportResponse(report, localToday) };
  }
}
