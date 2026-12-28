import { randomUUID } from "node:crypto";

import { ErrorCode } from "@aido/api/errors";
import { eq } from "drizzle-orm";
import request from "supertest";
import { z } from "zod";

import { notification, user as userTable } from "#api/platform/database/schema/index";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { todayIn } from "#test/fixtures/platform/clock.fixture";

// 현재 validator를 가져오면 새 계약으로 구 클라이언트를 검증하게 되므로 소비 필드를 고정한다.
const releasedTodoSchema = z.object({
  id: z.number().int(),
  userId: z.cuid(),
  title: z.string(),
  content: z.string().nullable().optional(),
  completed: z.boolean(),
  startDate: z.string(),
  endDate: z.string().nullable(),
  scheduledTime: z.iso.datetime().nullable(),
  isAllDay: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const releasedCategorySchema = z.object({
  id: z.number().int(),
  userId: z.string(),
  name: z.string(),
  color: z.string(),
  sortOrder: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const releasedTokensSchema = z.object({ accessToken: z.string(), refreshToken: z.string() });
const releasedPaginationSchema = z.object({
  nextCursor: z.number().int().nullable(),
  hasNext: z.boolean(),
  size: z.number(),
});
const releasedNotificationsSchema = z.object({
  notifications: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      body: z.string(),
      isRead: z.boolean(),
      createdAt: z.iso.datetime(),
      readAt: z.iso.datetime().nullable(),
    }),
  ),
  unreadCount: z.number().int(),
  hasMore: z.boolean(),
  nextCursor: z.number().int().nullable(),
});

// 1.19.0 앱의 달력이 읽는 칸이다
const releasedDailyCompletionsSchema = z.object({
  completions: z.array(
    z.object({
      date: z.string(),
      totalTodos: z.int().min(0),
      completedTodos: z.int().min(0),
      isComplete: z.boolean(),
      completionRate: z.number().min(0).max(100),
      categoryColors: z.array(z.string()),
    }),
  ),
  totalCompleteDays: z.int().min(0),
  multiDayTodos: z.array(z.unknown()).optional(),
  dateRange: z.object({ startDate: z.string(), endDate: z.string() }),
});

// 1.19.0 앱의 상태 조회. 새 계정이라 최신 리포트는 null이다
const releasedReportStatusSchema = z.object({
  nextWeeklyAt: z.iso.datetime(),
  nextMonthlyAt: z.iso.datetime(),
  daysUntilWeekly: z.int().nonnegative(),
  daysUntilMonthly: z.int().nonnegative(),
  latestWeekly: z.null(),
  latestMonthly: z.null(),
});

const releasedSummarySchema = z.object({
  date: z.string(),
  totalTodos: z.number().int(),
  completedTodos: z.number().int(),
  completionRate: z.number(),
  isComplete: z.boolean(),
  currentStreak: z.number().int(),
  topTodos: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      completed: z.boolean(),
      categoryColor: z.string(),
    }),
  ),
});

function releasedSuccess<T>(data: z.ZodType<T>) {
  return z.object({ success: z.literal(true), data, timestamp: z.number().int() });
}

const releasedErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({ code: z.string(), message: z.string() }),
  timestamp: z.number().int(),
});

describe("배포된 구 클라이언트 HTTP 호환성", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp();
  });

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  it("버전 헤더를 보내지 않는 1.7~1.9 앱의 인증·할 일·날짜·커서·알림·오류 요청을 그대로 수용한다", async () => {
    // Given
    const email = "unversioned@example.com";
    const password = "Test1234!";
    const user = await testContext.helpers.createVerifiedUser(email, password);
    const login = await request(testContext.app.getHttpServer())
      .post("/v1/auth/login")
      .send({ email, password })
      .expect(200);
    const tokens = releasedSuccess(releasedTokensSchema).parse(login.body).data;
    const refresh = await request(testContext.app.getHttpServer())
      .post("/v1/auth/refresh")
      .set("Authorization", `Bearer ${tokens.refreshToken}`)
      .expect(200);
    const refreshed = releasedSuccess(releasedTokensSchema).parse(refresh.body).data;
    const authorization = `Bearer ${refreshed.accessToken}`;
    const categoryId = await testContext.helpers.getDefaultCategoryId(refreshed.accessToken);

    // When
    const created = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", authorization)
      .send({ title: "구 앱의 할 일", categoryId, startDate: "2024-02-29" })
      .expect(201);

    // Then
    const todo = releasedSuccess(z.object({ todo: releasedTodoSchema, message: z.string() })).parse(
      created.body,
    ).data.todo;
    expect(todo).toMatchObject({ startDate: "2024-02-29", scheduledTime: null, isAllDay: true });
    expect(todo).not.toHaveProperty("commentCount");

    // When
    const updated = await request(testContext.app.getHttpServer())
      .patch(`/v1/todos/${todo.id}`)
      .set("Authorization", authorization)
      .send({ startDate: "2024-02-29", scheduledTime: "09:30", isAllDay: false })
      .expect(200);

    // Then
    const scheduled = releasedSuccess(
      z.object({ todo: releasedTodoSchema, message: z.string() }),
    ).parse(updated.body).data.todo;
    expect(scheduled.startDate).toBe("2024-02-29");
    expect(scheduled.scheduledTime).toMatch(/Z$/);

    // When
    const list = await request(testContext.app.getHttpServer())
      .get("/v1/todos")
      .set("Authorization", authorization)
      .query({
        size: "1",
        completed: "false",
        startDate: "2024-02-29",
        endDate: "2024-02-29",
      })
      .expect(200);

    // Then
    const page = releasedSuccess(
      z.object({ items: z.array(releasedTodoSchema), pagination: releasedPaginationSchema }),
    ).parse(list.body).data;
    expect(page.items.map((item) => item.id)).toContain(todo.id);
    expect(page.pagination.size).toBe(1);

    // Given
    await testContext.testDatabase
      .getClient()
      .insert(notification)
      .values(
        ["첫 알림", "다음 알림"].map((title) => ({
          userId: user.userId,
          type: "SYSTEM_NOTICE" as const,
          title,
          body: title,
        })),
      );

    // When
    const notifications = await request(testContext.app.getHttpServer())
      .get("/v1/notifications")
      .set("Authorization", authorization)
      .query({ limit: "1" })
      .expect(200);

    // Then
    const firstPage = releasedSuccess(releasedNotificationsSchema).parse(notifications.body).data;
    expect(firstPage.hasMore).toBe(true);

    // When
    const next = await request(testContext.app.getHttpServer())
      .get("/v1/notifications")
      .set("Authorization", authorization)
      .query({ limit: "1", cursor: String(firstPage.nextCursor) })
      .expect(200);

    // Then
    expect(
      releasedSuccess(releasedNotificationsSchema).parse(next.body).data.notifications,
    ).toHaveLength(1);

    // When
    const invalid = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", authorization)
      .send({ title: "잘못된 날짜", categoryId, startDate: "invalid-date" })
      .expect(400);

    // Then
    expect(releasedErrorSchema.parse(invalid.body).error.code).toBe(ErrorCode.SYS_0002);
  });

  it("같은 프로필을 캐시해도 헤더 없는 앱과 1.19.0에 각각 지원하는 아이콘을 준다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "profile-cache@example.com",
      "Test1234!",
    );
    const server = testContext.app.getHttpServer();
    const authorization = `Bearer ${user.accessToken}`;
    await request(server)
      .patch("/v1/auth/profile")
      .set("Authorization", authorization)
      .set("X-App-Version", "2.0.0")
      .send({ profileImage: "russian_blue" })
      .expect(200);

    // When
    const unversioned = await request(server)
      .get("/v1/auth/me")
      .set("Authorization", authorization)
      .expect(200);
    const released = await request(server)
      .get("/v1/auth/me")
      .set("Authorization", authorization)
      .set("X-App-Version", "1.19.0")
      .expect(200);

    // Then
    expect(unversioned.body.data.profileImage).toBe("scottish_fold");
    expect(released.body.data).toMatchObject({
      userId: user.userId,
      profileImage: "russian_blue",
      premiumIsTrial: false,
      premiumPlanType: null,
      premiumBillingGraceEndsAt: null,
    });
  });

  it("그림을 모르는 1.19.0 앱이 카테고리를 고쳐도 새 앱에서 고른 그림이 남는다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "legacy-category-icon@example.com",
      "Test1234!",
    );
    const server = testContext.app.getHttpServer();
    const authorization = `Bearer ${user.accessToken}`;
    const created = await request(server)
      .post("/v1/todo-categories")
      .set("Authorization", authorization)
      .set("X-App-Version", "1.19.0")
      .send({ name: "운동", color: "#00FF00" })
      .expect(201);
    const category = releasedSuccess(
      z.object({ category: releasedCategorySchema, message: z.string() }),
    ).parse(created.body).data.category;
    await request(server)
      .patch(`/v1/todo-categories/${category.id}`)
      .set("Authorization", authorization)
      .send({ icon: "paw" })
      .expect(200);

    // When
    const renamed = await request(server)
      .patch(`/v1/todo-categories/${category.id}`)
      .set("Authorization", authorization)
      .set("X-App-Version", "1.19.0")
      .send({ name: "헬스", color: "#0000FF" })
      .expect(200);

    // Then
    expect(created.body.data.category.icon).toBeNull();
    expect(
      releasedSuccess(z.object({ category: releasedCategorySchema, message: z.string() })).parse(
        renamed.body,
      ).data.category,
    ).toMatchObject({ name: "헬스", color: "#0000FF" });
    expect(renamed.body.data.category.icon).toBe("paw");
  });

  it("1.19.0의 검색·위젯 요약·알림함은 순서를 보내지 않아도 지금 순서와 모양 그대로다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "legacy-sort@example.com",
      "Test1234!",
    );
    const authorization = `Bearer ${user.accessToken}`;
    const categoryId = await testContext.helpers.getDefaultCategoryId(user.accessToken);
    const startDate = todayIn("Asia/Seoul");
    const schedules = [
      { title: "회의 종일", startDate: startDate.toString() },
      { title: "회의 아침", startDate: startDate.toString(), scheduledTime: "09:30" },
      { title: "회의 어제", startDate: startDate.subtract({ days: 1 }).toString() },
    ];
    for (const schedule of schedules) {
      await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", authorization)
        .set("X-Timezone", "Asia/Seoul")
        .send({ ...schedule, categoryId })
        .expect(201);
    }
    await testContext.testDatabase
      .getClient()
      .insert(notification)
      .values({ userId: user.userId, type: "SYSTEM_NOTICE", title: "공지", body: "공지" });
    const get = (path: string) =>
      request(testContext.app.getHttpServer())
        .get(path)
        .set("Authorization", authorization)
        .set("X-App-Version", "1.19.0")
        .set("X-Timezone", "Asia/Seoul")
        .expect(200);

    // When
    const search = await get("/v1/todos/search?q=%ED%9A%8C%EC%9D%98");
    const summary = await get("/v1/todos/summary");
    const inbox = await get("/v1/notifications/inbox");

    // Then
    const found = releasedSuccess(
      z.object({ items: z.array(releasedTodoSchema), pagination: releasedPaginationSchema }),
    ).parse(search.body).data;
    expect(found.items.map((item) => item.title)).toEqual(["회의 어제", "회의 아침", "회의 종일"]);
    const { topTodos } = releasedSuccess(releasedSummarySchema).parse(summary.body).data;
    expect(topTodos.map((item) => item.title)).toEqual(["회의 종일", "회의 아침"]);
    expect(
      releasedSuccess(releasedNotificationsSchema).parse(inbox.body).data.notifications,
    ).toHaveLength(1);
  });

  // 1.19.0 앱 코드가 보내는 쿼리 그대로다. 달력의 한 달 칸은 많아야 6주(42일)다.
  // 구독이나 기능 설정이 있어야 열리는 리포트·초대한 친구·콕 주고받기는 각자의 E2E가 본다
  it.each([
    { path: "/v1/todos", query: { startDate: "2026-08-02", endDate: "2026-08-02", size: "200" } },
    { path: "/v1/todos/search", query: { q: "운동" } },
    { path: "/v1/memos", query: { size: "20" } },
    { path: "/v1/notifications/inbox", query: { limit: "10" } },
    { path: "/v1/follows/friends", query: {} },
    { path: "/v1/follows/requests/received", query: {} },
    { path: "/v1/follows/requests/sent", query: {} },
    { path: "/v1/follows/search", query: { q: "아이두" } },
    { path: "/v1/blocks", query: { limit: "20" } },
    { path: "/v1/weekly-achievements", query: { year: "2026" } },
    {
      path: "/v1/daily-completions",
      query: { startDate: "2026-08-02", endDate: "2026-09-12" },
    },
  ])("1.19.0의 목록 요청 $path 받기", async ({ path, query }) => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "released-1-19@example.com",
      "Test1234!",
    );

    // When
    const response = await request(testContext.app.getHttpServer())
      .get(path)
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-App-Version", "1.19.0")
      .query(query);

    // Then
    expect(response.status).toBe(200);
  });

  it("이전 1.9 댓글 payload와 읽기 응답을 유지한다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "legacy-comments@example.com",
      "Test1234!",
    );
    const categoryId = await testContext.helpers.getDefaultCategoryId(user.accessToken);
    const created = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ title: "댓글의 할 일", categoryId, startDate: "2024-02-29" })
      .expect(201);
    const todo = releasedSuccess(z.object({ todo: releasedTodoSchema })).parse(created.body).data
      .todo;

    // When
    const written = await request(testContext.app.getHttpServer())
      .post(`/v1/todos/${todo.id}/comments`)
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ parentId: null, items: [{ clientRequestId: randomUUID(), content: "이전 앱 댓글" }] })
      .expect(201);

    // Then
    const comments = releasedSuccess(
      z.object({ comments: z.array(z.object({ id: z.string(), content: z.string() })) }),
    ).parse(written.body).data.comments;
    expect(comments[0]?.content).toBe("이전 앱 댓글");

    // When
    const conversation = await request(testContext.app.getHttpServer())
      .get(`/v1/todos/${todo.id}/conversation`)
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);

    // Then
    const read = releasedSuccess(
      z.object({
        items: z.array(z.object({ comment: z.object({ id: z.string(), content: z.string() }) })),
      }),
    ).parse(conversation.body).data;
    expect(read.items[0]?.comment.id).toBe(comments[0]?.id);
  });

  it("1.19.0 달력 요청은 categoryBreakdown이 더해져도 같은 합계와 색 순서를 읽는다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "legacy-calendar@example.com",
      "Test1234!",
    );
    const authorization = `Bearer ${user.accessToken}`;
    const [first, second] = await testContext.testDatabase.getClient().query.todoCategory.findMany({
      columns: { id: true },
      where: { userId: user.userId },
      orderBy: { id: "asc" },
    });
    if (first == null || second == null) {
      throw new Error("서로 다른 기본 카테고리가 필요합니다.");
    }
    for (const { id, color } of [
      { id: first.id, color: "#FFB3B3" },
      { id: second.id, color: "#00AA00" },
    ]) {
      await request(testContext.app.getHttpServer())
        .patch(`/v1/todo-categories/${id}`)
        .set("Authorization", authorization)
        .send({ color })
        .expect(200);
      await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", authorization)
        .send({ title: "달력의 할 일", categoryId: id, startDate: "2024-02-29" })
        .expect(201);
    }

    // When
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/daily-completions")
      .set("Authorization", authorization)
      .set("X-App-Version", "1.19.0")
      .query({ startDate: "2024-02-01", endDate: "2024-03-09" })
      .expect(200);

    // Then
    const calendar = releasedSuccess(releasedDailyCompletionsSchema).parse(response.body).data;
    expect(calendar).toEqual({
      completions: [
        {
          date: "2024-02-29",
          totalTodos: 2,
          completedTodos: 0,
          isComplete: false,
          completionRate: 0,
          categoryColors: ["#00AA00", "#FFB3B3"],
        },
      ],
      totalCompleteDays: 0,
      multiDayTodos: [],
      dateRange: { startDate: "2024-02-01", endDate: "2024-03-09" },
    });
  });

  it("1.19.0 앱의 프리미엄 사용자는 리포트 상태를 출시 때 모양으로 읽는다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "released-report-status@example.com",
      "Test1234!",
    );
    await testContext.testDatabase
      .getClient()
      .update(userTable)
      .set({ subscriptionStatus: "ACTIVE" })
      .where(eq(userTable.id, user.userId));

    // When
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/ai/reports/status")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-App-Version", "1.19.0")
      .expect(200);

    // Then
    const { status } = releasedSuccess(z.object({ status: releasedReportStatusSchema })).parse(
      response.body,
    ).data;
    expect(status).toMatchObject({ latestWeekly: null, latestMonthly: null });
  });
});
