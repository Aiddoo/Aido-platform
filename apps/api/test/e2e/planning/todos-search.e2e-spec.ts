import { successEnvelopeSchema } from "@aido/api/common";
import {
  createTodoResponseSchema,
  type SearchTodosQuery,
  type SearchTodosResponse,
  searchTodosResponseSchema,
} from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { TODO_SEARCH_LIMITS } from "@aido/api/vocabulary";
import request from "supertest";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { todayIn } from "#test/fixtures/platform/clock.fixture";

const TIMEZONE = "Asia/Seoul";

describe("할 일 검색 E2E (GET /v1/todos/search)", () => {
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
    const user = await testContext.helpers.createVerifiedUser("todo-search@test.com", "Test1234!");
    accessToken = user.accessToken;
    categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);
  });

  function requestSearch(query: Partial<SearchTodosQuery>) {
    return request(testContext.app.getHttpServer())
      .get("/v1/todos/search")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", TIMEZONE)
      .query(query);
  }

  async function search(query: Partial<SearchTodosQuery>): Promise<SearchTodosResponse> {
    const response = await requestSearch(query).expect(200);
    successEnvelopeSchema.parse(response.body);
    return searchTodosResponseSchema.parse(response.body.data);
  }

  async function createTodo(body: object) {
    const response = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", TIMEZONE)
      .send({ categoryId, startDate: todayIn(TIMEZONE).toString(), ...body })
      .expect(201);
    return createTodoResponseSchema.parse(response.body.data).todo;
  }

  it("목록과 같은 할 일 줄을 최근 것부터 주고 반복은 오늘 회차 한 줄로 준다", async () => {
    // Given
    const repeating = await createTodo({
      title: "물 마시기",
      repeat: { frequency: "DAILY", end: { type: "NEVER" } },
    });
    await createTodo({ title: "장보기" });
    const single = await createTodo({ title: "물병 씻기", items: [{ title: "뚜껑" }] });

    // When
    const page = await search({ q: " 물 " });

    // Then
    expect(page).toEqual({
      items: [single, repeating],
      pagination: { nextCursor: null, hasNext: false, size: 20 },
    });
  });

  it("nextCursor로 이어 읽는다", async () => {
    // Given
    const first = await createTodo({ title: "회의 1" });
    const second = await createTodo({ title: "회의 2" });

    // When
    const firstPage = await search({ q: "회의", size: 1 });
    const secondPage = await search({
      q: "회의",
      size: 1,
      cursor: firstPage.pagination.nextCursor ?? 0,
    });

    // Then
    expect(firstPage.items.map((todo) => todo.id)).toEqual([second.id]);
    expect(firstPage.pagination).toEqual({ nextCursor: second.id, hasNext: true, size: 1 });
    expect(secondPage.items.map((todo) => todo.id)).toEqual([first.id]);
    expect(secondPage.pagination.hasNext).toBe(false);
  });

  it("sort를 SCHEDULED_DATE로 보내면 날짜가 늦은 할 일부터 이어 읽는다", async () => {
    // Given
    const today = todayIn(TIMEZONE);
    const later = await createTodo({
      title: "회의 1",
      startDate: today.add({ days: 3 }).toString(),
    });
    const sooner = await createTodo({ title: "회의 2" });
    const query = { q: "회의", size: 1, sort: "SCHEDULED_DATE" } as const;

    // When
    const firstPage = await search(query);
    const secondPage = await search({ ...query, cursor: firstPage.pagination.nextCursor ?? 0 });

    // Then
    expect(firstPage.items.map((todo) => todo.id)).toEqual([later.id]);
    expect(secondPage.items.map((todo) => todo.id)).toEqual([sooner.id]);
    expect(secondPage.pagination.hasNext).toBe(false);
  });

  it.each([
    ["검색어가 없으면", {}],
    ["공백뿐이면", { q: "   " }],
    ["상한보다 길면", { q: "가".repeat(TODO_SEARCH_LIMITS.TERM_MAX_LENGTH + 1) }],
    ["커서가 정수 범위를 넘으면", { q: "물", cursor: 2_147_483_648 }],
  ])("%s 400 SYS_0002다", async (_name, query) => {
    // When
    const response = await requestSearch(query);

    // Then
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.SYS_0002);
  });
});
