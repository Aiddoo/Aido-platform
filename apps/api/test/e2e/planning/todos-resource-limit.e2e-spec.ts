import { TODO_LIMITS } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";
import request from "supertest";

import { todo, user as userTable } from "#api/platform/database/schema/index";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";

const CATEGORY_LIMIT = TODO_LIMITS.MAX_PER_CATEGORY;

describe("할 일 리소스 제한 E2E", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  const password = "Test1234!";

  it("여러 카테고리를 한 번에 조회해도 다른 사람의 할 일은 사용량에 포함하지 않는다", async () => {
    // Given
    const owner = await testContext.helpers.createVerifiedUser("limits-owner@test.com", password);
    const other = await testContext.helpers.createVerifiedUser("limits-other@test.com", password);
    const mine = await testContext.helpers.getDefaultCategoryId(owner.accessToken);
    const theirs = await testContext.helpers.getDefaultCategoryId(other.accessToken);
    await testContext.testDatabase
      .getClient()
      .insert(todo)
      .values(
        [owner, other].map(({ userId }) => ({
          userId,
          title: "가져오기 전 할 일",
          categoryId: userId === owner.userId ? mine : theirs,
          startDate: Temporal.PlainDate.from("2026-12-01"),
          updatedAt: nowInstant(),
          completed: false,
        })),
      );

    // When
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/todos/resource-limits")
      .query({ categoryIds: [theirs, mine, mine].join(",") })
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .expect(200);

    // Then
    expect(response.body.data).toEqual({
      maxPerCategory: CATEGORY_LIMIT,
      categories: [
        { categoryId: theirs, remainingCount: CATEGORY_LIMIT },
        { categoryId: mine, remainingCount: CATEGORY_LIMIT - 1 },
      ],
    });
  });

  describe("카테고리당 활성 Todo 제한", () => {
    it(`활성 Todo ${CATEGORY_LIMIT}개 도달 후 생성 시 403 에러, 리소스 제한 조회, categoryId 없이 조회`, async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "todo-limit-cat@test.com",
        password,
      );
      const accessToken = user.accessToken;
      const userId = user.userId;
      const categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);

      const db = testContext.testDatabase.getClient();
      const todos = Array.from({ length: CATEGORY_LIMIT }, (_, i) => ({
        userId,
        title: `활성 할 일 ${i + 1}`,
        categoryId,
        startDate: Temporal.PlainDate.from("2024-01-15"),
        updatedAt: nowInstant(),
        completed: false,
      }));
      await db.insert(todo).values(todos);

      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "초과 할 일",
          categoryId,
          startDate: "2024-01-15",
        })
        .expect(403);

      // Then
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe("TODO_0811");

      // When
      const limitResponse = await request(testContext.app.getHttpServer())
        .get(`/v1/todos/resource-limit?categoryId=${categoryId}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      // Then
      expect(limitResponse.body.data.activeCount).toBe(CATEGORY_LIMIT);
      expect(limitResponse.body.data.maxPerCategory).toBe(CATEGORY_LIMIT);

      // When
      const noIdResponse = await request(testContext.app.getHttpServer())
        .get("/v1/todos/resource-limit")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      // Then
      expect(noIdResponse.body.data.maxPerCategory).toBe(CATEGORY_LIMIT);
      expect(noIdResponse.body.data.activeCount).toBeUndefined();
    });
  });

  describe("활성 Todo 완료 후 생성 가능", () => {
    it("활성 Todo 1개 완료 후 새 Todo 생성 성공", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "todo-limit-complete@test.com",
        password,
      );
      const accessToken = user.accessToken;
      const userId = user.userId;
      const categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);

      const db = testContext.testDatabase.getClient();
      const todos = Array.from({ length: CATEGORY_LIMIT }, (_, i) => ({
        userId,
        title: `활성 할 일 ${i + 1}`,
        categoryId,
        startDate: Temporal.PlainDate.from("2024-01-15"),
        updatedAt: nowInstant(),
        completed: false,
      }));
      await db.insert(todo).values(todos);

      const firstTodo = await db.query.todo.findFirst({
        where: { userId },
        orderBy: { id: "asc" },
      });
      expect(firstTodo).toBeDefined();
      if (firstTodo == null) {
        throw new Error("첫 Todo가 있어야 한다");
      }
      const firstTodoId = firstTodo.id;

      // When
      await request(testContext.app.getHttpServer())
        .patch(`/v1/todos/${firstTodoId}/complete`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ completed: true })
        .expect(200);

      const response = await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "완료 후 새 할 일",
          categoryId,
          startDate: "2024-01-15",
        })
        .expect(201);

      // Then
      expect(response.body.data.todo.title).toBe("완료 후 새 할 일");
    });
  });

  describe("다른 카테고리에는 생성 가능", () => {
    it("한 카테고리가 꽉 차도 다른 카테고리에는 생성 가능", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "todo-limit-other-cat@test.com",
        password,
      );
      const accessToken = user.accessToken;
      const userId = user.userId;
      const fullCategoryId = await testContext.helpers.getDefaultCategoryId(accessToken);

      const catResponse = await request(testContext.app.getHttpServer())
        .post("/v1/todo-categories")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ name: "빈 카테고리", color: "#00FF00" })
        .expect(201);
      const emptyCategoryId = catResponse.body.data.category.id;

      const db = testContext.testDatabase.getClient();
      const todos = Array.from({ length: CATEGORY_LIMIT }, (_, i) => ({
        userId,
        title: `카테고리1 할 일 ${i + 1}`,
        categoryId: fullCategoryId,
        startDate: Temporal.PlainDate.from("2024-01-15"),
        updatedAt: nowInstant(),
        completed: false,
      }));
      await db.insert(todo).values(todos);

      // When
      await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "초과 할 일",
          categoryId: fullCategoryId,
          startDate: "2024-01-15",
        })
        .expect(403);

      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "다른 카테고리 할 일",
          categoryId: emptyCategoryId,
          startDate: "2024-01-15",
        })
        .expect(201);

      // Then
      expect(response.body.data.todo.title).toBe("다른 카테고리 할 일");
    });
  });

  describe("프리미엄/무료 동일 카테고리당 제한", () => {
    it("프리미엄 유저도 카테고리당 한도에 도달하면 생성 불가, 리소스 제한 조회 확인", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "todo-limit-premium@test.com",
        password,
      );
      const accessToken = user.accessToken;
      const userId = user.userId;

      const db = testContext.testDatabase.getClient();
      await db
        .update(userTable)
        .set({ subscriptionStatus: "ACTIVE" })
        .where(eq(userTable.id, userId));

      const categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);

      const todos = Array.from({ length: CATEGORY_LIMIT }, (_, i) => ({
        userId,
        title: `프리미엄 할 일 ${i + 1}`,
        categoryId,
        startDate: Temporal.PlainDate.from("2024-01-15"),
        updatedAt: nowInstant(),
        completed: false,
      }));
      await db.insert(todo).values(todos);

      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "프리미엄 초과 할 일",
          categoryId,
          startDate: "2024-01-15",
        })
        .expect(403);

      // Then
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe("TODO_0811");

      // When
      const limitResponse = await request(testContext.app.getHttpServer())
        .get(`/v1/todos/resource-limit?categoryId=${categoryId}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      // Then
      expect(limitResponse.body.data.maxPerCategory).toBe(CATEGORY_LIMIT);
      expect(limitResponse.body.data.activeCount).toBe(CATEGORY_LIMIT);
    });
  });
});
