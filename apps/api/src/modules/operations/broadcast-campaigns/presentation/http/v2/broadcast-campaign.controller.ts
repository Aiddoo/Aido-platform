import { ErrorCode } from "@aido/api/errors";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { Admin } from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import {
  ApiErrorResponse,
  ApiThrottledError,
} from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { CreateBroadcastCampaignUseCase } from "../../../application/use-cases/create-broadcast-campaign.use-case.js";
import { GetBroadcastCampaignUseCase } from "../../../application/use-cases/get-broadcast-campaign.use-case.js";
import { BroadcastCampaignId } from "../../../domain/broadcast-campaign-id.vo.js";
import { BroadcastCampaignRateLimits } from "../broadcast-campaigns.rate-limits.js";
import { BroadcastPurposePipe } from "../broadcast-purpose.pipe.js";
import {
  toBroadcastCampaignAcceptedResponse,
  toBroadcastCampaignResponse,
} from "./broadcast-campaign-response.mapper.js";
import {
  BroadcastCampaignAcceptedDto,
  BroadcastCampaignDto,
  BroadcastCampaignIdParamDto,
  CreateBroadcastCampaignDto,
} from "./broadcast-campaign.dto.js";

@ApiTags(SWAGGER_TAGS.ADMIN_NOTIFICATIONS)
@ApiBearerAuth()
@Controller({ path: "admin/notifications/broadcasts", version: API_VERSION.V2 })
export class BroadcastCampaignController {
  readonly #createBroadcastCampaign: Pick<CreateBroadcastCampaignUseCase, "execute">;
  readonly #getBroadcastCampaign: Pick<GetBroadcastCampaignUseCase, "execute">;

  constructor(
    createBroadcastCampaign: CreateBroadcastCampaignUseCase,
    getBroadcastCampaign: GetBroadcastCampaignUseCase,
  ) {
    this.#createBroadcastCampaign = createBroadcastCampaign;
    this.#getBroadcastCampaign = getBroadcastCampaign;
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Admin()
  @RateLimit(BroadcastCampaignRateLimits.createCampaign)
  @ApiDoc({
    summary: "브로드캐스트 캠페인 접수",
    operationId: "createBroadcastCampaign",
    description: `대상 필터의 사용자에게 보낼 알림 캠페인을 접수하고 바로 202를 돌려줍니다. 알림 생성과 발송은 백그라운드 작업이 500명씩 나눠 진행합니다.

- \`requestId\`가 같은 재요청은 새로 발송하지 않고 처음 접수한 캠페인을 돌려줍니다. 내용이 다르면 409(ADMIN_1405)입니다.
- \`localizedContent\`에 언어별 제목·본문을 주면 수신자 언어로 보냅니다. 없는 언어는 \`title\`·\`body\`로 보냅니다.
- \`delivery\`가 \`RECIPIENT_LOCAL_TIME\`이면 수신자 저장 시간대의 \`date\` \`localTime\`에 알림을 만듭니다. 이미 지났으면 다음 날 같은 시각입니다. 기본은 \`NOW\`입니다.
- 진행과 전달 결과는 \`GET /v2/admin/notifications/broadcasts/{campaignId}\`로 확인합니다.
- 관리자마다 분당 ${BroadcastCampaignRateLimits.createCampaign.limitPerMinute}회까지 접수합니다.`,
  })
  @ApiSuccessResponse({
    status: HttpStatus.ACCEPTED,
    description: "접수됨",
    type: BroadcastCampaignAcceptedDto,
  })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1401 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1402 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1406 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1405 })
  @ApiThrottledError()
  async create(
    @Body({ schema: CreateBroadcastCampaignDto, pipes: [BroadcastPurposePipe] })
    dto: CreateBroadcastCampaignDto,
  ): Promise<BroadcastCampaignAcceptedDto> {
    const { campaign } = await this.#createBroadcastCampaign.execute({
      requestId: dto.requestId,
      title: dto.title,
      body: dto.body,
      purpose: dto.purpose,
      ...(dto.localizedContent != null && { localizedContent: dto.localizedContent }),
      targetFilter: dto.targetFilter,
      ...(dto.action != null && { action: dto.action }),
      force: dto.force,
      delivery: dto.delivery,
    });
    return toBroadcastCampaignAcceptedResponse(campaign);
  }

  @Get(":campaignId")
  @Admin()
  @ApiDoc({
    summary: "브로드캐스트 캠페인 조회",
    operationId: "getBroadcastCampaign",
    description:
      "캠페인 분배 진행(처리한 대상·대기열에 올린 수)과 사용자별 발송 상태, 기기별 전달 결과를 집계해 돌려줍니다. 전달 결과는 공급자 receipt를 반영하는 1분 주기 작업 뒤에 갱신됩니다.",
  })
  @ApiSuccessResponse({ type: BroadcastCampaignDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1401 })
  @ApiErrorResponse({ errorCode: ErrorCode.ADMIN_1404 })
  async get(
    @Param({ schema: BroadcastCampaignIdParamDto }) params: BroadcastCampaignIdParamDto,
  ): Promise<BroadcastCampaignDto> {
    return toBroadcastCampaignResponse(
      await this.#getBroadcastCampaign.execute({
        campaignId: BroadcastCampaignId.reconstitute(params.campaignId),
      }),
    );
  }
}
