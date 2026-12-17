import {
  createTodoResponseSchema,
  friendTodoListResponseSchema,
  todoListResponseSchema,
  todoSchema,
  updateTodoResponseSchema,
} from "@aido/api/contracts/todo/v1";
import { eq } from "drizzle-orm";
import request from "supertest";

import { todoSeries } from "#api/platform/database/schema/index";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";

import { releasedTodoSchema } from "../fixtures/released-todo-response.schema.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function dateAfter(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
}

function nextMonday(): string {
  for (let days = 1; days <= 7; days += 1) {
    const date = dateAfter(days);
    if (new Date(`${date}T00:00:00.000Z`).getUTCDay() === 1) {
      return date;
    }
  }
  throw new Error("월요일을 찾지 못했다");
}

describe("할 일 응답의 반복 정보 E2E", () => {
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
    const user = await testContext.helpers.createVerifiedUser(
      "list-repeat@example.com",
      "Test1234!",
    );
    accessToken = user.accessToken;
    categoryId = await testContext.helpers.getDefaultCategoryId(accessToken);
  });

  function post(body: object) {
    return request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", "Asia/Seoul")
      .send(body);
  }

  function patch(id: number, body: object) {
    return request(testContext.app.getHttpServer())
      .patch(`/v1/todos/${id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", "Asia/Seoul")
      .send(body);
  }

  async function list(query: object = {}) {
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/todos")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", "Asia/Seoul")
      .query(query)
      .expect(200);
    return todoListResponseSchema.parse(response.body.data).items;
  }

  async function createSeries(title: string, repeat: object, startDate = dateAfter(1)) {
    const response = await post({ title, categoryId, startDate, repeat }).expect(201);
    return createTodoResponseSchema.parse(response.body.data);
  }

  it("구버전 제목 변경은 개인 설정을 보존하고 알림 끄기와 기본값 복원을 구분한다", async () => {
    // Given
    const created = await post({
      title: "약속",
      categoryId,
      startDate: dateAfter(1),
      scheduledTime: "00:05",
      isAllDay: false,
      priority: "HIGH",
      reminderMinutes: [5, 47],
    }).expect(201);
    const { todo } = createTodoResponseSchema.parse(created.body.data);
    // When
    const renamed = await patch(todo.id, { title: "약속 변경" }).expect(200);
    const disabled = await patch(todo.id, { reminderMinutes: [] }).expect(200);
    const restored = await patch(todo.id, { reminderMinutes: null, priority: "NONE" }).expect(200);
    // Then
    expect(releasedTodoSchema.parse(renamed.body.data.todo).title).toBe("약속 변경");
    expect(renamed.body.data.todo).toMatchObject({ priority: "HIGH", reminderMinutes: [47, 5] });
    expect(disabled.body.data.todo).toMatchObject({ priority: "HIGH", reminderMinutes: [] });
    expect(restored.body.data.todo).toMatchObject({ priority: "NONE", reminderMinutes: null });
  });

  it("개별 회차의 우선순위를 보존하며 이후 알림만 변경한다", async () => {
    // Given
    const created = await post({
      title: "매일",
      categoryId,
      startDate: dateAfter(1),
      priority: "LOW",
      reminderMinutes: [30],
      scheduledTime: "15:00",
      isAllDay: false,
      repeat: { frequency: "DAILY", end: { type: "COUNT", count: 3 } },
    }).expect(201);
    const { todo } = createTodoResponseSchema.parse(created.body.data);
    await patch(todo.id, { priority: "HIGH" }).expect(200);
    // When
    await patch(todo.id, { scope: "THIS_AND_FOLLOWING", reminderMinutes: [15, 5] }).expect(200);
    const items = await list();
    // Then
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.priority).toBe(item.id === todo.id ? "HIGH" : "LOW");
      expect(item.reminderMinutes).toEqual([15, 5]);
    }
  });

  it("단일 할 일은 repeat와 occurrenceDate가 null이다", async () => {
    // Given
    const created = await post({ title: "단일", categoryId, startDate: dateAfter(1) }).expect(201);
    // When
    const items = await list();
    // Then
    expect(createTodoResponseSchema.parse(created.body.data).todo).toMatchObject({
      repeat: null,
      occurrenceDate: null,
    });
    expect(items).toEqual([expect.objectContaining({ repeat: null, occurrenceDate: null })]);
  });

  it("반복 회차는 목록·단건·생성 응답에서 같은 규칙과 회차 날짜를 준다", async () => {
    // Given
    const startDate = nextMonday();
    const created = await createSeries(
      "월목 운동",
      { frequency: "WEEKLY", interval: 1, weekdays: ["MON", "THU"], end: { type: "NEVER" } },
      startDate,
    );
    const expected = {
      repeat: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: ["MON", "THU"],
        end: { type: "NEVER" },
      },
      occurrenceDate: startDate,
    };
    // When
    const items = await list({ startDate, endDate: startDate });
    const single = await request(testContext.app.getHttpServer())
      .get(`/v1/todos/${created.todo.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    // Then
    expect(created.todo).toMatchObject(expected);
    expect(items).toEqual([expect.objectContaining({ id: created.todo.id, ...expected })]);
    expect(todoSchema.parse(single.body.data)).toMatchObject(expected);
  });

  it("끝낸 반복의 회차도 종료가 담긴 규칙을 그대로 준다", async () => {
    // Given
    const created = await createSeries("끝낼 반복", {
      frequency: "DAILY",
      end: { type: "NEVER" },
    });
    await patch(created.todo.id, { repeat: null }).expect(200);
    // When
    const items = await list({
      startDate: created.todo.startDate,
      endDate: created.todo.startDate,
    });
    // Then
    expect(items[0]?.repeat).toMatchObject({
      frequency: "DAILY",
      end: { type: "UNTIL", date: expect.any(String) },
    });
  });

  it("규칙이 없는 옛 묶음은 묶음 ID는 남고 repeat는 null이다", async () => {
    // Given
    const created = await createSeries("옛 묶음", { frequency: "DAILY", end: { type: "NEVER" } });
    await testContext.testDatabase
      .getClient()
      .delete(todoSeries)
      .where(eq(todoSeries.id, created.series?.id ?? ""));
    // When
    const items = await list({
      startDate: created.todo.startDate,
      endDate: created.todo.startDate,
    });
    // Then
    expect(items[0]).toMatchObject({ recurrenceGroupId: created.series?.id, repeat: null });
  });

  it("다른 날로 옮긴 회차도 occurrenceDate는 원래 날짜를 유지한다", async () => {
    // Given
    const created = await createSeries("옮길 회차", {
      frequency: "DAILY",
      end: { type: "COUNT", count: 3 },
    });
    const moved = dateAfter(30);
    // When
    const response = await patch(created.todo.id, { startDate: moved }).expect(200);
    // Then
    expect(updateTodoResponseSchema.parse(response.body.data).todo).toMatchObject({
      startDate: moved,
      occurrenceDate: created.todo.startDate,
    });
    const items = await list({ startDate: moved, endDate: moved });
    expect(items).toEqual([
      expect.objectContaining({ id: created.todo.id, occurrenceDate: created.todo.startDate }),
    ]);
  });

  it("출시 앱 스키마로도 새 키를 버리고 파싱한다", async () => {
    // Given
    await createSeries("출시 앱", { frequency: "DAILY", end: { type: "NEVER" } });
    // When
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/todos")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    // Then
    expect(
      response.body.data.items.map((item: unknown) => releasedTodoSchema.parse(item)),
    ).toHaveLength(response.body.data.items.length);
  });

  it("친구에게 보이는 목록에는 repeat와 occurrenceDate 키가 없다", async () => {
    // Given
    const friend = await testContext.helpers.createVerifiedUser(
      "list-repeat-friend@example.com",
      "Test1234!",
    );
    const owner = await testContext.helpers.createVerifiedUser(
      "list-repeat-owner@example.com",
      "Test1234!",
    );
    await testContext.helpers.createFriendship(friend, owner);
    const ownerCategoryId = await testContext.helpers.getDefaultCategoryId(owner.accessToken);
    await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .set("X-Timezone", "Asia/Seoul")
      .send({
        title: "친구가 보는 반복",
        priority: "HIGH",
        reminderMinutes: [45, 5],
        categoryId: ownerCategoryId,
        startDate: dateAfter(1),
        repeat: { frequency: "DAILY", end: { type: "NEVER" } },
      })
      .expect(201);
    // When
    const response = await request(testContext.app.getHttpServer())
      .get(`/v1/todos/friends/${owner.userId}`)
      .set("Authorization", `Bearer ${friend.accessToken}`)
      .expect(200);
    // Then
    const { items } = friendTodoListResponseSchema.parse(response.body.data);
    expect(items.length).toBeGreaterThan(0);
    for (const item of response.body.data.items) {
      expect(item).not.toHaveProperty("priority");
      expect(item).not.toHaveProperty("reminderMinutes");
      expect(item).not.toHaveProperty("repeat");
      expect(item).not.toHaveProperty("occurrenceDate");
      expect(item.recurrenceGroupId).toEqual(expect.any(String));
    }
  });
});
