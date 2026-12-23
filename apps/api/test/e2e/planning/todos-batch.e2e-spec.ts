import { randomUUID } from "node:crypto";

import { successEnvelopeSchema } from "@aido/api/common";
import {
  type CreateTodoBatchInput,
  type CreateTodoBatchResponse,
  createTodoBatchResponseSchema,
  type CreateTodoInput,
  type TodoBatchLineRejectedErrorDetails,
  todoBatchLineRejectedErrorDetailsSchema,
  todoSchema,
} from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { TODO_BATCH_LIMITS, TODO_ITEM_LIMITS, TODO_LIMITS } from "@aido/api/vocabulary";
import request from "supertest";

import { todo } from "#api/platform/database/schema/index";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { todayIn } from "#test/fixtures/platform/clock.fixture";

const TIMEZONE = "Asia/Seoul";
const MISSING_CATEGORY_ID = 2_000_000;

describe("할 일 여러 개 한 번에 만들기 E2E (POST /v1/todos/batch)", () => {
  let testContext: E2eTestContext;
  let accessToken: string;
  let categoryId: number;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
    const user = await testContext.helpers.createVerifiedUser("todo-batch@test.com", "Test1234!");
    accessToken = user.accessToken;
    categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);
  });

  function line(title: string, overrides: Partial<CreateTodoInput> = {}): CreateTodoInput {
    return {
      title,
      categoryId,
      startDate: todayIn(TIMEZONE).toString(),
      isAllDay: true,
      visibility: "PUBLIC",
      ...overrides,
    };
  }

  function postBatch(body: CreateTodoBatchInput) {
    return request(testContext.app.getHttpServer())
      .post("/v1/todos/batch")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", TIMEZONE)
      .send(body);
  }

  it("만든 할 일을 상세 조회와 같은 모양으로 주고 다시 보내면 같은 응답이다", async () => {
    // Given
    const body = {
      requestId: randomUUID(),
      todos: [
        line("장보기", { items: [{ title: "우유" }], priority: "HIGH" }),
        line("물 마시기", { repeat: { frequency: "DAILY", end: { type: "NEVER" } } }),
      ],
    };

    // When
    const created = await postBatch(body).expect(201);
    const replayed = await postBatch(body).expect(201);

    // Then
    successEnvelopeSchema.parse(created.body);
    const { todos }: CreateTodoBatchResponse = createTodoBatchResponseSchema.parse(
      created.body.data,
    );
    expect(todos.map((todo) => todo.title)).toEqual(["장보기", "물 마시기"]);
    expect(replayed.body.data).toEqual(created.body.data);
    for (const todo of todos) {
      const detail = await request(testContext.app.getHttpServer())
        .get(`/v1/todos/${todo.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
      expect(todoSchema.parse(detail.body.data)).toEqual(todo);
    }
  });

  it("같은 requestId에 다른 본문이면 409 TODO_0847이다", async () => {
    // Given
    const requestId = randomUUID();
    await postBatch({ requestId, todos: [line("하나")] }).expect(201);

    // When
    const response = await postBatch({ requestId, todos: [line("둘")] });

    // Then
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ErrorCode.TODO_0847);
  });

  it("막힌 줄이 있으면 422 TODO_0848과 그 줄의 위치·코드를 준다", async () => {
    // Given
    const todos = [line("하나"), line("막힘", { categoryId: MISSING_CATEGORY_ID })];
    const blocked: TodoBatchLineRejectedErrorDetails = {
      index: 1,
      code: ErrorCode.TODO_CATEGORY_0851,
    };

    // When
    const response = await postBatch({ requestId: randomUUID(), todos });

    // Then
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe(ErrorCode.TODO_0848);
    expect(todoBatchLineRejectedErrorDetailsSchema.parse(response.body.error.details)).toEqual(
      blocked,
    );
  });

  it("계약이 허락하는 가장 큰 한글 본문을 받는다", async () => {
    // Given
    const longest = "가".repeat(TODO_LIMITS.TITLE_MAX_LENGTH);
    const items = Array.from({ length: TODO_ITEM_LIMITS.MAX_PER_TODO }, () => ({ title: longest }));
    const todos = Array.from({ length: TODO_BATCH_LIMITS.MAX_TODOS }, () =>
      line(longest, { items }),
    );

    // When
    const response = await postBatch({ requestId: randomUUID(), todos });

    // Then
    expect(response.status).toBe(201);
    expect(response.body.data.todos).toHaveLength(TODO_BATCH_LIMITS.MAX_TODOS);
  });

  it.each([
    ["requestId가 UUID가 아니면", { requestId: "not-a-uuid", count: 1 }],
    ["줄이 없으면", { requestId: randomUUID(), count: 0 }],
    ["줄이 상한을 넘으면", { requestId: randomUUID(), count: TODO_BATCH_LIMITS.MAX_TODOS + 1 }],
  ])("%s 400 SYS_0002다", async (_name, { requestId, count }) => {
    // Given
    const todos = Array.from({ length: count }, (_, index) => line(`할 일 ${index}`));

    // When
    const response = await postBatch({ requestId, todos });

    // Then
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.SYS_0002);
  });

  it("토큰이 없으면 401이다", async () => {
    // When
    const response = await request(testContext.app.getHttpServer())
      .post("/v1/todos/batch")
      .send({});

    // Then
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe(ErrorCode.AUTH_0101);
  });

  it("제목이나 하위 할 일에 NUL 문자가 있으면 400이고 아무것도 만들지 않는다", async () => {
    // When
    const responses = [
      await postBatch({ requestId: randomUUID(), todos: [line("물"), line("a\u0000b")] }),
      await postBatch({
        requestId: randomUUID(),
        todos: [line("장보기", { items: [{ title: "우\u0000유" }] })],
      }),
    ];

    // Then
    expect(responses.map(({ status, body }) => [status, body.error.code])).toEqual([
      [400, ErrorCode.SYS_0002],
      [400, ErrorCode.SYS_0002],
    ]);
    await expect(testContext.testDatabase.getClient().$count(todo)).resolves.toBe(0);
  });
});
