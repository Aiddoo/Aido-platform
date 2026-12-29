import { ErrorCode } from "@aido/api/errors";
import {
  Header,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { UserIdParamDto } from "#api/platform/http/dtos/user-id-param.dto";
import { AppVersion } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiAppVersionHeader } from "#api/platform/http/swagger/decorators/api-header.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import {
  ApiCreatedSuccessResponse,
  ApiSuccessResponse,
} from "#api/platform/http/swagger/decorators/api-response.decorator";

import { GetNudgeCooldownUseCase } from "../../../application/use-cases/get-nudge-cooldown.use-case.js";
import { GetNudgeLimitUseCase } from "../../../application/use-cases/get-nudge-limit.use-case.js";
import { GetReceivedNudgesUseCase } from "../../../application/use-cases/get-received-nudges.use-case.js";
import { GetSentNudgesUseCase } from "../../../application/use-cases/get-sent-nudges.use-case.js";
import { MarkNudgeReadUseCase } from "../../../application/use-cases/mark-nudge-read.use-case.js";
import { SendNudgeUseCase } from "../../../application/use-cases/send-nudge.use-case.js";
import {
  toCreateNudgeResponse,
  toMarkNudgeReadResponse,
  toNudgeCooldownResponse,
  toNudgeLimitInfoResponse,
  toReceivedNudgesResponse,
  toSentNudgesResponse,
} from "./nudge-response.mapper.js";
import {
  CreateNudgeResponseDto,
  GetNudgesQueryDto,
  MarkNudgeReadResponseDto,
  NudgeCooldownResponseDto,
  NudgeIdParamDto,
  NudgeLimitInfoDto,
  ReceivedNudgesResponseDto,
  SendNudgeDto,
  SentNudgesResponseDto,
} from "./nudge.dto.js";

@ApiTags(SWAGGER_TAGS.NUDGES)
@ApiBearerAuth()
@Controller({ path: "nudges", version: API_VERSION.V1 })
export class NudgeController {
  readonly #getReceivedNudgesUseCase: GetReceivedNudgesUseCase;
  readonly #getSentNudgesUseCase: GetSentNudgesUseCase;
  readonly #getNudgeLimitUseCase: GetNudgeLimitUseCase;
  readonly #getNudgeCooldownUseCase: GetNudgeCooldownUseCase;
  readonly #sendNudgeUseCase: SendNudgeUseCase;
  readonly #markNudgeReadUseCase: MarkNudgeReadUseCase;

  constructor(
    getReceivedNudgesUseCase: GetReceivedNudgesUseCase,
    getSentNudgesUseCase: GetSentNudgesUseCase,
    getNudgeLimitUseCase: GetNudgeLimitUseCase,
    getNudgeCooldownUseCase: GetNudgeCooldownUseCase,
    sendNudgeUseCase: SendNudgeUseCase,
    markNudgeReadUseCase: MarkNudgeReadUseCase,
  ) {
    this.#getReceivedNudgesUseCase = getReceivedNudgesUseCase;
    this.#getSentNudgesUseCase = getSentNudgesUseCase;
    this.#getNudgeLimitUseCase = getNudgeLimitUseCase;
    this.#getNudgeCooldownUseCase = getNudgeCooldownUseCase;
    this.#sendNudgeUseCase = sendNudgeUseCase;
    this.#markNudgeReadUseCase = markNudgeReadUseCase;
  }

  @Post()
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA, 기본값: UTC)",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "콕 찌르기",
    operationId: "sendNudge",
    description: `친구의 할 일을 콕 찌릅니다.

**요청 필드**
- \`receiverId\` (필수): 콕 찌를 친구 ID
- \`todoId\` (필수): 찔러줄 할 일 ID
- \`message\` (선택): 메시지 (최대 200자)

**제한**
- 오늘의, 아직 끝내지 않은 할 일에만 콕 찌르기 가능(끝낸 할 일도 NUDGE_1106)
- FREE: 일 3회, ACTIVE: 무제한
- 동일 Todo에 24시간 쿨다운`,
  })
  @ApiCreatedSuccessResponse({ type: CreateNudgeResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1104 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1106 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1103 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1101 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1102 })
  async sendNudge(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: SendNudgeDto }) dto: SendNudgeDto,
    @Timezone() tz: string,
  ): Promise<CreateNudgeResponseDto> {
    const nudge = await this.#sendNudgeUseCase.execute({
      senderId: user.userId,
      receiverId: dto.receiverId,
      todoId: dto.todoId,
      message: dto.message,
      timezone: tz,
    });

    return toCreateNudgeResponse(nudge);
  }

  @Get("received")
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "받은 콕 찌름 목록 조회",
    operationId: "getReceivedNudges",
    description: `받은 콕 찌름 목록을 커서 기반 페이지네이션으로 조회합니다.

**쿼리 파라미터**
- \`limit\` (기본값: 20): 조회 개수 (1-50)
- \`cursor\`: 페이지네이션 커서`,
  })
  @ApiSuccessResponse({ type: ReceivedNudgesResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getReceivedNudges(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: GetNudgesQueryDto }) query: GetNudgesQueryDto,
    @AppVersion() appVersion?: string,
  ): Promise<ReceivedNudgesResponseDto> {
    const result = await this.#getReceivedNudgesUseCase.execute({
      userId: user.userId,
      cursor: query.cursor,
      size: query.limit,
    });

    return toReceivedNudgesResponse(result, appVersion);
  }

  @Get("sent")
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "보낸 콕 찌름 목록 조회",
    operationId: "getSentNudges",
    description: `보낸 콕 찌름 목록을 커서 기반 페이지네이션으로 조회합니다.

**쿼리 파라미터**
- \`limit\` (기본값: 20): 조회 개수 (1-50)
- \`cursor\`: 페이지네이션 커서`,
  })
  @ApiSuccessResponse({ type: SentNudgesResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getSentNudges(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: GetNudgesQueryDto }) query: GetNudgesQueryDto,
    @AppVersion() appVersion?: string,
  ): Promise<SentNudgesResponseDto> {
    const result = await this.#getSentNudgesUseCase.execute({
      userId: user.userId,
      cursor: query.cursor,
      size: query.limit,
    });

    return toSentNudgesResponse(result, appVersion);
  }

  @Get("limit")
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA, 기본값: UTC)",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "일일 콕 찌르기 제한 정보 조회",
    operationId: "getNudgeLimitInfo",
    deprecated: true,
    description: `지원하는 마지막 앱 버전: 1.16.x. 새 앱은 \`GET /v1/entitlements\`의 콕 사용량을 씁니다.

오늘 사용한 콕 찌르기 횟수와 남은 횟수를 확인합니다.

**제한 정책**: FREE 일 3회, ACTIVE 무제한`,
  })
  @ApiSuccessResponse({ type: NudgeLimitInfoDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getLimitInfo(
    @CurrentUser() user: CurrentUserPayload,
    @Timezone() tz: string,
  ): Promise<NudgeLimitInfoDto> {
    const limitInfo = await this.#getNudgeLimitUseCase.execute({
      userId: user.userId,
      timezone: tz,
    });

    return toNudgeLimitInfoResponse(limitInfo);
  }

  @Get("cooldown/:userId")
  @ApiDoc({
    summary: "특정 친구에 대한 쿨다운 상태 조회",
    operationId: "getNudgeCooldownInfo",
    deprecated: true,
    description: `지원하는 마지막 앱 버전: 1.11.0. 새 앱은 부르지 않습니다.

특정 친구에게 가장 최근 보낸 콕 찌르기 기준 쿨다운 상태를 확인합니다.
실제 콕 찌르기는 동일 Todo 단위로 24시간 쿨다운이 적용됩니다.

**쿨다운 정책**: 동일 Todo에 24시간 내 다시 콕 찌르기 불가`,
  })
  @ApiSuccessResponse({ type: NudgeCooldownResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getCooldownInfo(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: UserIdParamDto }) params: UserIdParamDto,
  ): Promise<NudgeCooldownResponseDto> {
    const cooldownInfo = await this.#getNudgeCooldownUseCase.execute({
      senderId: user.userId,
      receiverId: params.userId,
    });

    return toNudgeCooldownResponse(cooldownInfo);
  }

  @Patch(":id/read")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "콕 찌름 읽음 처리",
    operationId: "markNudgeAsRead",
    description: `받은 콕 찌름을 읽음 상태로 변경합니다.`,
  })
  @ApiSuccessResponse({ type: MarkNudgeReadResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.NUDGE_1105 })
  async markAsRead(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: NudgeIdParamDto }) params: NudgeIdParamDto,
  ): Promise<MarkNudgeReadResponseDto> {
    await this.#markNudgeReadUseCase.execute({
      userId: user.userId,
      nudgeId: params.id,
    });

    return toMarkNudgeReadResponse();
  }
}
