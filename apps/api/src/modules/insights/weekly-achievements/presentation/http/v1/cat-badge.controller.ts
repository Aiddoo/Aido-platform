import { ErrorCode } from "@aido/api/errors";
import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";

import { ListCatBadgesUseCase } from "../../../application/use-cases/list-cat-badges.use-case.js";
import { toCatBadgeListResponse } from "./cat-badge-response.mapper.js";
import { CatBadgeListResponseDto } from "./cat-badge.dto.js";

@ApiTags(SWAGGER_TAGS.WEEKLY_ACHIEVEMENTS)
@ApiBearerAuth()
@Controller({ path: "cat-badges", version: API_VERSION.V1 })
export class CatBadgeController {
  readonly #listCatBadges: ListCatBadgesUseCase;

  constructor(listCatBadges: ListCatBadgesUseCase) {
    this.#listCatBadges = listCatBadges;
  }

  @Get()
  @ApiDoc({
    summary: "고양이 배지 목록 조회",
    operationId: "getCatBadges",
    description: `
## 고양이 배지 목록

모든 고양이 배지의 기준과 지금까지 센 수, 만난 시각을 돌려줍니다. 요금제와 관계없이 같습니다.
끝난 주의 주간 기록으로만 세므로 이번 주에 한 일은 다음 월요일 집계 뒤에 들어갑니다.

### 인증 필요
\`Authorization: Bearer {accessToken}\`

### 요청 예시
\`\`\`
GET /cat-badges
\`\`\`
		`,
  })
  @ApiSuccessResponse({ type: CatBadgeListResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  async getCatBadges(@CurrentUser() user: CurrentUserPayload): Promise<CatBadgeListResponseDto> {
    return toCatBadgeListResponse(await this.#listCatBadges.execute({ userId: user.userId }));
  }
}
