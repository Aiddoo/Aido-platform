import { ErrorCode } from "@aido/api/errors";
import { TODO_SCHEDULES_LIMITS } from "@aido/api/vocabulary";
import { Body, Controller, HttpCode, HttpStatus, Param, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import {
  ApiErrorResponse,
  ApiThrottledError,
} from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { ChangeTodoCategoryUseCase } from "../../../application/use-cases/change-todo-category.use-case.js";
import { ReorderTodoUseCase } from "../../../application/use-cases/reorder-todo.use-case.js";
import { SetTodoCompletedUseCase } from "../../../application/use-cases/set-todo-completed.use-case.js";
import { UpdateTodoScheduleUseCase } from "../../../application/use-cases/update-todo-schedule.use-case.js";
import { UpdateTodoSchedulesUseCase } from "../../../application/use-cases/update-todo-schedules.use-case.js";
import { UpdateTodoTitleUseCase } from "../../../application/use-cases/update-todo-title.use-case.js";
import { UpdateTodoVisibilityUseCase } from "../../../application/use-cases/update-todo-visibility.use-case.js";
import { TodoRateLimits } from "../todos.rate-limits.js";
import { toTodoResponse } from "./todo-response.mapper.js";
import {
  ChangeTodoCategoryDto,
  ReorderTodoDto,
  ReorderTodoResponseDto,
  TodoIdParamDto,
  ToggleTodoCompleteDto,
  UpdateTodoResponseDto,
  UpdateTodoScheduleDto,
  UpdateTodoSchedulesDto,
  UpdateTodoSchedulesResponseDto,
  UpdateTodoTitleDto,
  UpdateTodoVisibilityDto,
} from "./todo.dto.js";

@ApiTags(SWAGGER_TAGS.TODOS)
@ApiBearerAuth()
@Controller({ path: "todos", version: API_VERSION.V1 })
export class TodoFieldController {
  readonly #toggleTodoCompleteUseCase: SetTodoCompletedUseCase;
  readonly #updateTodoVisibilityUseCase: UpdateTodoVisibilityUseCase;
  readonly #changeTodoCategoryUseCase: ChangeTodoCategoryUseCase;
  readonly #updateTodoScheduleUseCase: UpdateTodoScheduleUseCase;
  readonly #updateTodoSchedulesUseCase: UpdateTodoSchedulesUseCase;
  readonly #updateTodoTitleUseCase: UpdateTodoTitleUseCase;
  readonly #reorderTodoUseCase: ReorderTodoUseCase;

  constructor(
    toggleTodoCompleteUseCase: SetTodoCompletedUseCase,
    updateTodoVisibilityUseCase: UpdateTodoVisibilityUseCase,
    changeTodoCategoryUseCase: ChangeTodoCategoryUseCase,
    updateTodoScheduleUseCase: UpdateTodoScheduleUseCase,
    updateTodoSchedulesUseCase: UpdateTodoSchedulesUseCase,
    updateTodoTitleUseCase: UpdateTodoTitleUseCase,
    reorderTodoUseCase: ReorderTodoUseCase,
  ) {
    this.#toggleTodoCompleteUseCase = toggleTodoCompleteUseCase;
    this.#updateTodoVisibilityUseCase = updateTodoVisibilityUseCase;
    this.#changeTodoCategoryUseCase = changeTodoCategoryUseCase;
    this.#updateTodoScheduleUseCase = updateTodoScheduleUseCase;
    this.#updateTodoSchedulesUseCase = updateTodoSchedulesUseCase;
    this.#updateTodoTitleUseCase = updateTodoTitleUseCase;
    this.#reorderTodoUseCase = reorderTodoUseCase;
  }

  @Patch(":id/complete")
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA). 없으면 저장된 사용자 시간대",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "할 일 완료 상태 토글",
    operationId: "toggleTodoComplete",
    description: `할 일의 완료 상태를 변경합니다.

**요청 필드**: \`completed\` (boolean, 필수)

**하위 항목과의 관계**
- 부모 할 일의 완료/미완료는 하위 항목의 완료 상태에 **영향을 주지 않습니다**
- 하위 항목이 전부 완료(3/3)되어도 부모 할 일은 **자동 완료되지 않습니다**
- 부모 할 일의 완료 여부만 스트릭/마일스톤/일일 완료 알림에 반영됩니다
- 하위 항목의 완료 토글은 \`PATCH /todos/:id/items/:itemId\` API를 사용하세요`,
  })
  @ApiSuccessResponse({ type: UpdateTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  async toggleComplete(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: ToggleTodoCompleteDto }) dto: ToggleTodoCompleteDto,
    @Timezone() timezone: string,
  ): Promise<UpdateTodoResponseDto> {
    const todo = await this.#toggleTodoCompleteUseCase.execute({
      id: params.id,
      userId: user.userId,
      completed: dto.completed,
      timezone,
    });

    return {
      message: dto.completed ? "할 일이 완료되었습니다." : "할 일이 미완료로 변경되었습니다.",
      todo: toTodoResponse(todo),
    };
  }

  @Patch(":id/visibility")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "할 일 공개 범위 변경",
    operationId: "updateTodoVisibility",
    description: `할 일의 공개 범위를 변경합니다.

**요청 필드**: \`visibility\` (PUBLIC/PRIVATE, 필수)`,
  })
  @ApiSuccessResponse({ type: UpdateTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  async updateVisibility(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: UpdateTodoVisibilityDto }) dto: UpdateTodoVisibilityDto,
  ): Promise<UpdateTodoResponseDto> {
    const todo = await this.#updateTodoVisibilityUseCase.execute({
      id: params.id,
      userId: user.userId,
      visibility: dto.visibility,
    });

    return {
      message: `공개 범위가 ${dto.visibility}로 변경되었습니다.`,
      todo: toTodoResponse(todo),
    };
  }

  @Patch(":id/category")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "할 일 카테고리 변경",
    operationId: "updateTodoCategory",
    description: `할 일의 카테고리를 변경합니다.

**요청 필드**: \`categoryId\` (number, 필수)`,
  })
  @ApiSuccessResponse({ type: UpdateTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_CATEGORY_0851 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0811 })
  async updateCategory(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: ChangeTodoCategoryDto }) dto: ChangeTodoCategoryDto,
  ): Promise<UpdateTodoResponseDto> {
    const todo = await this.#changeTodoCategoryUseCase.execute({
      id: params.id,
      userId: user.userId,
      categoryId: dto.categoryId,
    });

    return {
      message: "카테고리가 변경되었습니다.",
      todo: toTodoResponse(todo),
    };
  }

  @Patch(":id/schedule")
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA). 없으면 저장된 사용자 시간대",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "할 일 일정 변경",
    operationId: "updateTodoSchedule",
    description: `할 일의 날짜와 시간을 변경합니다.

**요청 필드** (\`startDate\` 필수, 나머지 선택)
- \`startDate\`: 시작일 (YYYY-MM-DD)
- \`endDate\`: 종료일 (YYYY-MM-DD)
- \`scheduledTime\`: 예정 시간 (HH:mm, 24시간 형식). 어디서든 그 시각입니다. 순간은 \`X-Timezone\`(없으면 저장된 사용자 시간대)으로 만듭니다.
- \`isAllDay\`: 종일 여부
- \`reminderMinutes\`: 시작 전 알림(분, 최대 2개). 생략하면 그대로, null이면 기본값, 빈 배열이면 끕니다.`,
  })
  @ApiSuccessResponse({ type: UpdateTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  async updateSchedule(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: UpdateTodoScheduleDto }) dto: UpdateTodoScheduleDto,
    @Timezone({ preserveIfMissing: true }) timezone: string | undefined,
  ): Promise<UpdateTodoResponseDto> {
    const todo = await this.#updateTodoScheduleUseCase.execute({
      id: params.id,
      userId: user.userId,
      schedule: {
        startDate: Temporal.PlainDate.from(dto.startDate),
        endDate: dto.endDate == null ? null : Temporal.PlainDate.from(dto.endDate),
        scheduledTime: dto.scheduledTime ?? null,
        reminderMinutes: dto.reminderMinutes,
        isAllDay: dto.isAllDay ?? true,
      },
      timezone,
    });

    return {
      message: "일정이 변경되었습니다.",
      todo: toTodoResponse(todo),
    };
  }

  @Patch("schedules")
  @HttpCode(HttpStatus.OK)
  @RateLimit(TodoRateLimits.updateSchedules)
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA). 없으면 저장된 사용자 시간대",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "할 일 여러 개의 일정 변경",
    operationId: "updateTodoSchedules",
    description: `할 일을 최대 ${TODO_SCHEDULES_LIMITS.MAX_TODOS}개까지 한 번에 옮깁니다. 모두 한 트랜잭션이라 도중에 실패하면 하나도 옮기지 않습니다.

**요청 필드** (\`items\`의 네 칸 모두 필수)
- \`todoId\`: 옮길 할 일. 같은 할 일을 두 번 보내면 400(SYS_0002)입니다.
- \`startDate\`: 시작일 (YYYY-MM-DD)
- \`endDate\`: 종료일 (YYYY-MM-DD, 하루짜리면 null)
- \`scheduledTime\`: 예정 시간 (HH:mm, 종일이면 null). 어디서든 그 시각입니다.

**동작**
- 반복 할 일은 그 회차만 옮깁니다. 하위 항목·완료 상태·알림 설정(\`reminderMinutes\`)은 그대로이고 알림은 새 시각으로 다시 잡습니다.
- 지웠거나 내 할 일이 아닌 것은 \`skipped\`에 \`TODO_0801\`과 함께 담고 나머지는 옮깁니다.
- 이미 그 일정인 할 일도 \`movedTodoIds\`에 들어가 같은 요청을 다시 보내도 답이 같습니다.
- 사용자당 1분에 ${TodoRateLimits.updateSchedules.limitPerMinute}회까지입니다.`,
  })
  @ApiSuccessResponse({ type: UpdateTodoSchedulesResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiThrottledError()
  async updateSchedules(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: UpdateTodoSchedulesDto }) dto: UpdateTodoSchedulesDto,
    @Timezone({ preserveIfMissing: true }) timezone: string | undefined,
  ): Promise<UpdateTodoSchedulesResponseDto> {
    return this.#updateTodoSchedulesUseCase.execute({
      userId: user.userId,
      changes: dto.items.map(({ todoId, startDate, endDate, scheduledTime }) => ({
        todoId,
        startDate: Temporal.PlainDate.from(startDate),
        endDate: endDate == null ? null : Temporal.PlainDate.from(endDate),
        scheduledTime,
      })),
      timezone,
    });
  }

  @Patch(":id/title")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "할 일 제목 수정",
    operationId: "updateTodoTitle",
    description: `할 일의 제목을 수정합니다.

**요청 필드**
- \`title\`: 할 일 제목 (1-200자, 필수)`,
  })
  @ApiSuccessResponse({ type: UpdateTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  async updateTitle(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: UpdateTodoTitleDto }) dto: UpdateTodoTitleDto,
  ): Promise<UpdateTodoResponseDto> {
    const todo = await this.#updateTodoTitleUseCase.execute({
      id: params.id,
      userId: user.userId,
      title: dto.title,
    });

    return {
      message: "할 일이 수정되었습니다.",
      todo: toTodoResponse(todo),
    };
  }

  @Patch(":id/reorder")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "할 일 순서 변경",
    operationId: "reorderTodo",
    description: `할 일을 다른 할 일의 앞 또는 뒤로 이동합니다. 드래그 앤 드롭 UI에 적합합니다.

**요청 필드**
- \`targetTodoId\` (선택): 기준이 되는 할 일 ID. 생략 시 맨 앞/뒤로 이동
- \`position\` (필수): 기준 할 일의 앞(\`before\`) 또는 뒤(\`after\`)`,
  })
  @ApiSuccessResponse({ type: ReorderTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0801 })
  async reorder(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: TodoIdParamDto }) params: TodoIdParamDto,
    @Body({ schema: ReorderTodoDto }) dto: ReorderTodoDto,
  ): Promise<ReorderTodoResponseDto> {
    const todo = await this.#reorderTodoUseCase.execute({
      id: params.id,
      userId: user.userId,
      targetTodoId: dto.targetTodoId,
      position: dto.position,
    });

    return {
      message: "할 일 순서가 변경되었습니다.",
      todo: toTodoResponse(todo),
    };
  }
}
