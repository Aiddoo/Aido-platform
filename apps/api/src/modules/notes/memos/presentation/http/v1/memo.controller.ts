import { ErrorCode } from "@aido/api/errors";
import {
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  MEMO_LIMITS,
} from "@aido/api/vocabulary";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { type RequestClient } from "#api/platform/http/request-client/request-client";
import { CurrentRequestClient } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import {
  ApiCreatedSuccessResponse,
  ApiSuccessResponse,
} from "#api/platform/http/swagger/decorators/api-response.decorator";

import { ChangeMemoPinnedUseCase } from "../../../application/use-cases/change-memo-pinned.use-case.js";
import { CreateMemoUseCase } from "../../../application/use-cases/create-memo.use-case.js";
import { DeleteMemoUseCase } from "../../../application/use-cases/delete-memo.use-case.js";
import { GetMemoResourceLimitUseCase } from "../../../application/use-cases/get-memo-resource-limit.use-case.js";
import { GetMemoUseCase } from "../../../application/use-cases/get-memo.use-case.js";
import { ListMemosUseCase } from "../../../application/use-cases/list-memos.use-case.js";
import { ReorderMemoUseCase } from "../../../application/use-cases/reorder-memo.use-case.js";
import { RewriteMemoUseCase } from "../../../application/use-cases/rewrite-memo.use-case.js";
import { MEMO_LAST_SUPPORTED_APP_NOTICE } from "./memo-last-supported-app.constants.js";
import {
  MEMO_RESPONSE_MESSAGES,
  toMemoDetailResponse,
  toMemoListResponse,
  toMemoMutationResponse,
  toMemoResourceLimitResponse,
} from "./memo-response.mapper.js";
import {
  CreateMemoDto,
  GetMemosQueryDto,
  MemoDeleteResponseDto,
  MemoDetailResponseDto,
  MemoIdParamDto,
  MemoListResponseDto,
  MemoMutationResponseDto,
  MemoResourceLimitResponseDto,
  ReorderMemoDto,
  ToggleMemoPinDto,
  UpdateMemoDto,
} from "./memo.dto.js";

@ApiTags(SWAGGER_TAGS.MEMOS)
@ApiBearerAuth()
@Controller({ path: "memos", version: API_VERSION.V1 })
export class MemoController {
  readonly #getMemoResourceLimit: GetMemoResourceLimitUseCase;
  readonly #createMemo: CreateMemoUseCase;
  readonly #listMemos: ListMemosUseCase;
  readonly #getMemo: GetMemoUseCase;
  readonly #rewriteMemo: RewriteMemoUseCase;
  readonly #changeMemoPinned: ChangeMemoPinnedUseCase;
  readonly #reorderMemo: ReorderMemoUseCase;
  readonly #deleteMemo: DeleteMemoUseCase;

  constructor(
    getMemoResourceLimit: GetMemoResourceLimitUseCase,
    createMemo: CreateMemoUseCase,
    listMemos: ListMemosUseCase,
    getMemo: GetMemoUseCase,
    rewriteMemo: RewriteMemoUseCase,
    changeMemoPinned: ChangeMemoPinnedUseCase,
    reorderMemo: ReorderMemoUseCase,
    deleteMemo: DeleteMemoUseCase,
  ) {
    this.#getMemoResourceLimit = getMemoResourceLimit;
    this.#createMemo = createMemo;
    this.#listMemos = listMemos;
    this.#getMemo = getMemo;
    this.#rewriteMemo = rewriteMemo;
    this.#changeMemoPinned = changeMemoPinned;
    this.#reorderMemo = reorderMemo;
    this.#deleteMemo = deleteMemo;
  }

  @Get("resource-limit")
  @ApiDoc({
    summary: "메모 리소스 제한 정보 조회",
    operationId: "getMemoResourceLimit",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

사용자의 현재 메모 개수와 최대 한도를 조회합니다.

**응답 필드**
- \`currentCount\`: 현재 메모 개수
- \`maxPerUser\`: 사용자당 최대 메모 수 (${MEMO_LIMITS.MAX_PER_USER}개)`,
  })
  @ApiSuccessResponse({ type: MemoResourceLimitResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getResourceLimit(
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<MemoResourceLimitResponseDto> {
    const limit = await this.#getMemoResourceLimit.execute({ userId: user.userId });
    return toMemoResourceLimitResponse(limit);
  }

  @Post()
  @ApiDoc({
    summary: "메모 생성",
    operationId: "createMemo",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

새로운 메모를 생성합니다.

**필수 필드**
- \`content\`: 메모 내용 (1-${MEMO_LIMITS.MAX_CONTENT_LENGTH}자)

### 제한사항

| 항목 | 제한 |
|------|------|
| 사용자당 최대 메모 | ${MEMO_LIMITS.MAX_PER_USER}개 |
| 메모 내용 길이 | 1-${MEMO_LIMITS.MAX_CONTENT_LENGTH}자 |

### 재시도

선택 헤더 \`${IDEMPOTENCY_KEY_HEADER}\`(${IDEMPOTENCY_KEY_MAX_LENGTH}자 이하 인쇄 가능한 ASCII)를 저장 한 번마다 새로 만들어 보냅니다.
응답을 받지 못해 같은 키로 다시 보내면 새로 만들지 않고 그 키로 처음 만든 메모를 돌려줍니다. 같은 키로 글이 다르면 409 \`MEMO_2004\`입니다. 미전송 시 요청마다 만듭니다.`,
  })
  @ApiCreatedSuccessResponse({ type: MemoMutationResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2003 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2004 })
  async create(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: CreateMemoDto }) dto: CreateMemoDto,
    @CurrentRequestClient() client: RequestClient,
  ): Promise<MemoMutationResponseDto> {
    const memo = await this.#createMemo.execute({
      userId: user.userId,
      content: dto.content,
      idempotencyKey: client.idempotencyKey,
    });
    return toMemoMutationResponse(memo, MEMO_RESPONSE_MESSAGES.CREATED);
  }

  @Get()
  @ApiDoc({
    summary: "메모 목록 조회",
    operationId: "getMemos",
    deprecated: true,
    description: `2.0.0부터도 기존 메모 내보내기에서 이 목록을 읽습니다.

메모 목록을 조회합니다. 고정된 메모가 먼저 표시됩니다.

**정렬 순서**: 고정 여부(고정 우선) → 수동 순서(내림차순) → ID(내림차순)

**페이지네이션**: 커서 기반. \`pagination.nextCursor\`를 다음 요청의 \`cursor\`에 전달합니다.`,
  })
  @ApiSuccessResponse({ type: MemoListResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async findMany(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: GetMemosQueryDto }) query: GetMemosQueryDto,
  ): Promise<MemoListResponseDto> {
    const page = await this.#listMemos.execute({
      userId: user.userId,
      cursor: query.cursor,
      size: query.size,
    });
    return toMemoListResponse(page);
  }

  @Get(":id")
  @ApiDoc({
    summary: "메모 상세 조회",
    operationId: "getMemo",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모 ID로 단일 메모를 조회합니다.`,
  })
  @ApiSuccessResponse({ type: MemoDetailResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  async findOne(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
  ): Promise<MemoDetailResponseDto> {
    const memo = await this.#getMemo.execute({ userId: user.userId, memoId: params.id });
    return toMemoDetailResponse(memo);
  }

  @Patch(":id")
  @ApiDoc({
    summary: "메모 수정",
    operationId: "updateMemo",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모 내용을 수정합니다.`,
  })
  @ApiSuccessResponse({ type: MemoMutationResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  async update(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
    @Body({ schema: UpdateMemoDto }) dto: UpdateMemoDto,
  ): Promise<MemoMutationResponseDto> {
    const memo = await this.#rewriteMemo.execute({
      userId: user.userId,
      memoId: params.id,
      content: dto.content,
    });
    return toMemoMutationResponse(memo, MEMO_RESPONSE_MESSAGES.UPDATED);
  }

  @Patch(":id/pin")
  @ApiDoc({
    summary: "메모 고정/해제",
    operationId: "toggleMemoPin",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모를 고정하거나 해제합니다. 고정된 메모는 목록 상단에 표시됩니다.`,
  })
  @ApiSuccessResponse({ type: MemoMutationResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  async setPinned(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
    @Body({ schema: ToggleMemoPinDto }) dto: ToggleMemoPinDto,
  ): Promise<MemoMutationResponseDto> {
    const memo = await this.#changeMemoPinned.execute({
      userId: user.userId,
      memoId: params.id,
      isPinned: dto.isPinned,
    });
    return toMemoMutationResponse(
      memo,
      dto.isPinned ? MEMO_RESPONSE_MESSAGES.PINNED : MEMO_RESPONSE_MESSAGES.UNPINNED,
    );
  }

  @Patch(":id/reorder")
  @ApiDoc({
    summary: "메모 순서 변경",
    operationId: "reorderMemo",
    deprecated: true,
    description: `지원하는 마지막 앱 버전은 1.14.2입니다.

메모의 순서를 변경합니다.

- \`targetMemoId\`: 기준 메모 ID (생략 시 맨 앞/뒤로 이동)
- \`position\`: \`before\`(기준 앞) 또는 \`after\`(기준 뒤)`,
  })
  @ApiSuccessResponse({ type: MemoMutationResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2002 })
  async reorder(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
    @Body({ schema: ReorderMemoDto }) dto: ReorderMemoDto,
  ): Promise<MemoMutationResponseDto> {
    const memo = await this.#reorderMemo.execute({
      userId: user.userId,
      memoId: params.id,
      targetMemoId: dto.targetMemoId,
      position: dto.position,
    });
    return toMemoMutationResponse(memo, MEMO_RESPONSE_MESSAGES.REORDERED);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "메모 삭제",
    operationId: "deleteMemo",
    deprecated: true,
    description: `${MEMO_LAST_SUPPORTED_APP_NOTICE}

메모를 영구 삭제합니다.`,
  })
  @ApiSuccessResponse({ type: MemoDeleteResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.MEMO_2001 })
  async remove(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: MemoIdParamDto }) params: MemoIdParamDto,
  ): Promise<MemoDeleteResponseDto> {
    await this.#deleteMemo.execute({ userId: user.userId, memoId: params.id });
    return { message: MEMO_RESPONSE_MESSAGES.DELETED };
  }
}
