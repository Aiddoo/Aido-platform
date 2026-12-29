import { ErrorCode } from "@aido/api/errors";
import { Body, Controller, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiCreatedSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";

import { ConvertMemoToTodoUseCase } from "../../../application/use-cases/convert-memo-to-todo.use-case.js";
import { ConvertMemoToTodosUseCase } from "../../../application/use-cases/convert-memo-to-todos.use-case.js";
import { toConvertedTodoDraft, toConvertedTodoDrafts } from "./memo-command.mapper.js";
import { MEMO_LAST_SUPPORTED_APP_NOTICE } from "./memo-last-supported-app.constants.js";
import {
  toConvertMemoToTodoResponse,
  toConvertMemoToTodosResponse,
} from "./memo-response.mapper.js";
import {
  ConvertMemoToTodoDto,
  ConvertMemoToTodoResponseDto,
  ConvertMemoToTodosDto,
  ConvertMemoToTodosResponseDto,
  MemoIdParamDto,
} from "./memo.dto.js";

@ApiTags(SWAGGER_TAGS.MEMOS)
@ApiBearerAuth()
@Controller({ path: "memos", version: API_VERSION.V1 })
export class MemoConversionController {
  readonly #convertMemoToTodo: ConvertMemoToTodoUseCase;
  readonly #convertMemoToTodos: ConvertMemoToTodosUseCase;

  constructor(
    convertMemoToTodo: ConvertMemoToTodoUseCase,
    convertMemoToTodos: ConvertMemoToTodosUseCase,
  ) {
    this.#convertMemoToTodo = convertMemoToTodo;
    this.#convertMemoToTodos = convertMemoToTodos;
  }

  @Post(":id/convert-to-todo")
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA, 기본값: UTC)",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "메모를 할 일로 변환",
    operationId: "convertMemoToTodo",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모를 할 일로 변환합니다. 변환 후 원본 메모는 삭제됩니다.

**필수 필드**
- \`categoryId\`: 할 일 카테고리 ID
- \`startDate\`: 시작 날짜 (YYYY-MM-DD)

**선택 필드**
- \`endDate\`: 종료 날짜 (YYYY-MM-DD)
- \`scheduledTime\`: 예정 시간 (HH:mm). \`X-Timezone\` 헤더 기반으로 UTC 변환
- \`isAllDay\`: 종일 여부 (기본값: true)
- \`visibility\`: 공개 범위 (PUBLIC/PRIVATE, 기본값: PUBLIC)
- \`items\`: 하위 항목 배열 (선택, 최대 20개). 할 일과 함께 체크리스트를 일괄 생성합니다.

메모 내용이 할 일의 \`title\`(최대 200자)로 변환됩니다. 200자를 초과하면 잘립니다.`,
  })
  @ApiCreatedSuccessResponse({ type: ConvertMemoToTodoResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_CATEGORY_0851 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0811 })
  async convertToTodo(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
    @Body({ schema: ConvertMemoToTodoDto }) dto: ConvertMemoToTodoDto,
    @Timezone({ preserveIfMissing: true }) tz: string | undefined,
  ): Promise<ConvertMemoToTodoResponseDto> {
    const todo = await this.#convertMemoToTodo.execute({
      userId: user.userId,
      memoId: params.id,
      timezone: tz,
      todo: toConvertedTodoDraft(dto),
    });
    return toConvertMemoToTodoResponse(todo);
  }

  @Post(":id/convert-to-todos")
  @ApiHeader({
    name: "X-Timezone",
    required: false,
    description: "사용자 타임존 (IANA, 기본값: UTC)",
    example: "Asia/Seoul",
  })
  @ApiDoc({
    summary: "메모를 여러 할 일로 일괄 변환",
    operationId: "convertMemoToTodos",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모를 AI 파싱 결과 기반으로 여러 할 일로 일괄 변환합니다.
변환 후 원본 메모는 삭제됩니다.

## 📱 클라이언트 통합 가이드
\`\`\`
1. POST /ai/parse-memo           → AI가 메모를 다중 Todo+SubTodo로 파싱
2. 사용자에게 결과 표시            → 검토/수정 기회 제공
3. POST /memos/:id/convert-to-todos → 이 엔드포인트로 일괄 생성
\`\`\`

## 📝 입력
- \`todos[]\`: 생성할 할 일 배열 (1-5개)
  - 각 todo: title, categoryId, startDate (필수) + endDate, scheduledTime, isAllDay, visibility, items (선택)
  - 반복 일정: isRecurring + recurrence (daysOfWeek, endDate)

## ⚡ 트랜잭션
- 모든 Todo가 순차 생성된 후 메모가 삭제됩니다.
- 중간에 실패 시 이미 생성된 Todo는 유지되고 메모도 유지됩니다.`,
  })
  @ApiCreatedSuccessResponse({ type: ConvertMemoToTodosResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0107 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_CATEGORY_0851 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0811 })
  @ApiErrorResponse({ errorCode: ErrorCode.TODO_0813 })
  async convertToTodos(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
    @Body({ schema: ConvertMemoToTodosDto }) dto: ConvertMemoToTodosDto,
    @Timezone({ preserveIfMissing: true }) tz: string | undefined,
  ): Promise<ConvertMemoToTodosResponseDto> {
    const todos = await this.#convertMemoToTodos.execute({
      userId: user.userId,
      memoId: params.id,
      timezone: tz,
      todos: toConvertedTodoDrafts(dto),
    });
    return toConvertMemoToTodosResponse(todos);
  }
}
