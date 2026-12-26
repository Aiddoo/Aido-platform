import { successEnvelopeSchema } from "@aido/api/common";
import {
  createTodoResponseSchema,
  type UpdateTodoSchedulesInput,
  updateTodoSchedulesResponseSchema,
} from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { TODO_SCHEDULES_LIMITS } from "@aido/api/vocabulary";
import request from "supertest";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { todayIn, wallClockInstant } from "#test/fixtures/platform/clock.fixture";

const TIMEZONE = "Asia/Seoul";

type ScheduleChange = UpdateTodoSchedulesInput["items"][number];

describe("할 일 여러 개 일정 변경 E2E (PATCH /v1/todos/schedules)", () => {
  let testContext: E2eTestContext;
  let accessToken: string;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
    const user = await testContext.helpers.createVerifiedUser(
      "todo-schedules@test.com",
      "Test1234!",
    );
    accessToken = user.accessToken;
  });

  const today = () => todayIn(TIMEZONE);

  function change(todoId: number, overrides: Partial<ScheduleChange> = {}): ScheduleChange {
    return {
      todoId,
      startDate: today().add({ days: 1 }).toString(),
      endDate: null,
      scheduledTime: null,
      ...overrides,
    };
  }

  function patchSchedules(items: readonly object[], timezone = TIMEZONE) {
    return request(testContext.app.getHttpServer())
      .patch("/v1/todos/schedules")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", timezone)
      .send({ items });
  }

  async function createTodo(token: string, body: object = {}) {
    const response = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Timezone", TIMEZONE)
      .send({
        title: "장보기",
        categoryId: await testContext.helpers.getDefaultCategoryId(token),
        startDate: today().toString(),
        ...body,
      })
      .expect(201);
    return createTodoResponseSchema.parse(response.body.data).todo;
  }

  async function findTodo(todoId: number) {
    const response = await request(testContext.app.getHttpServer())
      .get(`/v1/todos/${todoId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    return response.body.data;
  }

  it("내 할 일은 옮기고 남의 할 일과 지운 할 일은 까닭과 함께 돌려준다", async () => {
    // Given
    const other = await testContext.helpers.createVerifiedUser("other@test.com", "Test1234!");
    const othersTodo = await createTodo(other.accessToken);
    const mine = await createTodo(accessToken, { items: [{ title: "우유" }] });
    const occurrence = await createTodo(accessToken, {
      title: "물 마시기",
      repeat: { frequency: "DAILY", end: { type: "NEVER" } },
    });
    const deleted = await createTodo(accessToken);
    await request(testContext.app.getHttpServer())
      .delete(`/v1/todos/${deleted.id}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    // When
    const response = await patchSchedules([
      change(othersTodo.id),
      change(occurrence.id, { scheduledTime: "09:30" }),
      change(deleted.id),
      change(mine.id),
    ]);

    // Then
    expect(response.status).toBe(200);
    successEnvelopeSchema.parse(response.body);
    expect(updateTodoSchedulesResponseSchema.parse(response.body.data)).toEqual({
      movedTodoIds: [occurrence.id, mine.id],
      skipped: [
        { todoId: othersTodo.id, code: ErrorCode.TODO_0801 },
        { todoId: deleted.id, code: ErrorCode.TODO_0801 },
      ],
    });
    const tomorrow = today().add({ days: 1 });
    expect(await findTodo(mine.id)).toMatchObject({
      startDate: tomorrow.toString(),
      items: [expect.objectContaining({ title: "우유" })],
    });
    expect(await findTodo(occurrence.id)).toMatchObject({
      startDate: tomorrow.toString(),
      occurrenceDate: occurrence.occurrenceDate,
      scheduledLocalTime: "09:30",
      scheduledTime: wallClockInstant(tomorrow, "09:30", TIMEZONE).toString({
        fractionalSecondDigits: 3,
      }),
    });
  });

  it("요청한 시간대의 시각으로 순간을 만든다", async () => {
    // Given
    const todo = await createTodo(accessToken);
    const timezone = "America/Los_Angeles";

    // When
    await patchSchedules([change(todo.id, { scheduledTime: "09:30" })], timezone).expect(200);

    // Then
    const tomorrow = today().add({ days: 1 });
    expect((await findTodo(todo.id)).scheduledTime).toBe(
      wallClockInstant(tomorrow, "09:30", timezone).toString({ fractionalSecondDigits: 3 }),
    );
  });

  it.each([
    ["할 일이 하나도 없으면", () => []],
    [
      "상한보다 하나 많으면",
      () =>
        Array.from({ length: TODO_SCHEDULES_LIMITS.MAX_TODOS + 1 }, (_, index) =>
          change(index + 1),
        ),
    ],
    ["같은 할 일이 두 번 있으면", () => [change(1), change(1)]],
    ["종료일이 시작일보다 앞서면", () => [change(1, { endDate: today().toString() })]],
  ])("%s 400 SYS_0002다", async (_name, items) => {
    // When
    const response = await patchSchedules(items());

    // Then
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ErrorCode.SYS_0002);
  });

  it("토큰이 없으면 401이다", async () => {
    // When
    const response = await request(testContext.app.getHttpServer())
      .patch("/v1/todos/schedules")
      .send({ items: [change(1)] });

    // Then
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe(ErrorCode.AUTH_0101);
  });
});
