import { ErrorCode } from "@aido/api/errors";
import { Controller, Get, Query } from "@nestjs/common";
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

import { GetTodoResourceLimitsUseCase } from "../../../application/use-cases/get-todo-resource-limits.use-case.js";
import {
  TodoResourceLimitQueryDto,
  TodoResourceLimitResponseDto,
  TodoResourceLimitsQueryDto,
  TodoResourceLimitsResponseDto,
} from "./todo.dto.js";

@ApiTags(SWAGGER_TAGS.TODOS)
@ApiBearerAuth()
@Controller({ path: "todos", version: API_VERSION.V1 })
export class TodoResourceLimitController {
  readonly #getLimits: GetTodoResourceLimitsUseCase;

  constructor(getLimits: GetTodoResourceLimitsUseCase) {
    this.#getLimits = getLimits;
  }

  @Get("resource-limit")
  @ApiDoc({
    summary: "카테고리당 활성 할 일 리소스 제한 정보 조회",
    operationId: "getTodoResourceLimit",
    description: `카테고리당 활성(미완료) 할 일 최대 한도를 조회합니다.
categoryId를 지정하면 해당 카테고리의 현재 활성 할 일 개수도 함께 반환합니다.

**응답 필드**
- \`maxPerCategory\`: 카테고리당 최대 활성 할 일 수 (ADMIN을 포함해 모든 사용자 동일)
- \`activeCount\`: 해당 카테고리의 현재 활성 할 일 개수 (categoryId 지정 시)`,
  })
  @ApiSuccessResponse({ type: TodoResourceLimitResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  async getResourceLimit(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: TodoResourceLimitQueryDto }) query: TodoResourceLimitQueryDto,
  ): Promise<TodoResourceLimitResponseDto> {
    const { maxPerCategory, categories } = await this.#getLimits.execute({
      userId: user.userId,
      categoryIds: query.categoryId == null ? [] : [query.categoryId],
    });
    const [category] = categories;
    return category == null
      ? { maxPerCategory }
      : { maxPerCategory, activeCount: category.activeCount };
  }

  @Get("resource-limits")
  @ApiDoc({
    summary: "선택한 카테고리의 활성 할 일 한도와 남은 자리 조회",
    operationId: "getTodoResourceLimits",
    description:
      "선택한 카테고리마다 본인의 미완료 할 일과 진행 중인 반복 규칙을 합산해 남은 자리를 계산합니다. 같은 ID는 처음 한 번만 반환합니다. ID를 생략하면 공통 한도와 빈 목록을 반환합니다.",
  })
  @ApiSuccessResponse({ type: TodoResourceLimitsResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  async getResourceLimits(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: TodoResourceLimitsQueryDto }) query: TodoResourceLimitsQueryDto,
  ): Promise<TodoResourceLimitsResponseDto> {
    const { maxPerCategory, categories } = await this.#getLimits.execute({
      userId: user.userId,
      categoryIds: query.categoryIds ?? [],
    });
    return {
      maxPerCategory,
      categories: categories.map(({ categoryId, remainingCount }) => ({
        categoryId,
        remainingCount,
      })),
    };
  }
}
