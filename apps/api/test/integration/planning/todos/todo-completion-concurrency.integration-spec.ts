import { TransactionHost } from "@nestjs-cls/transactional";
import { omit } from "es-toolkit";

import { TodoReadRepositoryPort } from "#api/modules/planning/todos/application/ports/todo-read.repository.port";
import { AddTodoItemUseCase } from "#api/modules/planning/todos/application/use-cases/add-todo-item.use-case";
import { EditTodoUseCase } from "#api/modules/planning/todos/application/use-cases/edit-todo.use-case";
import {
  type SetTodoCompletedInput,
  SetTodoCompletedUseCase,
} from "#api/modules/planning/todos/application/use-cases/set-todo-completed.use-case";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todo, todoCategory, user, userPreference } from "#api/platform/database/schema/index";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { createUserPreferenceRowFixture } from "#test/fixtures/identity/user-preference-row.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import type { TestDatabaseClient } from "#test/setup/test-database";
import { waitForBlockedQuery } from "#test/setup/wait-for-blocked-query";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "../../../e2e/helpers/e2e-app-factory.js";

const TIMEZONE = "Asia/Seoul";
const BEFORE_MIDNIGHT = Temporal.Instant.from("2027-01-04T14:59:59Z");
const TODAY = Temporal.PlainDate.from("2027-01-04");
type TodoTarget = Omit<SetTodoCompletedInput, "completed">;

describe("ApplyTodoCompletionEffectsUseCase — 동시 완료 (실제 PostgreSQL)", () => {
  const clock = new FixedClock(BEFORE_MIDNIGHT);
  let context: E2eTestContext;
  let client: TestDatabaseClient;

  beforeAll(async () => {
    context = await createE2eApp({
      customizeBuilder: (builder) => builder.overrideProvider(ClockPort).useValue(clock),
    });
    client = context.testDatabase.getClient();
  });
  beforeEach(async () => {
    clock.advanceBy(clock.now().until(BEFORE_MIDNIGHT));
    await context.reset();
  });
  afterAll(async () => {
    await destroyE2eApp(context);
  });

  async function createPair(secondDate = TODAY) {
    const owner = createUserRowFixture({ id: createEntityId() });
    const userId = owner.id;
    const category = createTodoCategoryRowFixture({ userId });
    await client.insert(user).values(owner);
    await client
      .insert(userPreference)
      .values(createUserPreferenceRowFixture({ userId, timezone: TIMEZONE }));
    await client.insert(todoCategory).values(category);
    const [first, second] = await client
      .insert(todo)
      .values(
        [TODAY, secondDate].map((startDate) =>
          omit(createTodoRowFixture({ userId, categoryId: category.id, startDate }), ["id"]),
        ),
      )
      .returning({ id: todo.id });
    if (first == null || second == null) {
      throw new Error("할 일 두 개가 필요합니다");
    }
    return {
      userId,
      first: { id: first.id, userId, timezone: TIMEZONE },
      second: { id: second.id, userId, timezone: TIMEZONE },
    };
  }

  function complete(target: TodoTarget) {
    return context.module.get(SetTodoCompletedUseCase).execute({ ...target, completed: true });
  }

  async function progress(userId: string, date = TODAY) {
    const stats = await context.module
      .get(TodoReadRepositoryPort)
      .getTodayTodoStats(UserId.reconstitute(userId), date);
    const preference = await client.query.userPreference.findFirst({
      columns: { currentStreak: true, longestStreak: true, lastCompletedDate: true },
      where: { userId },
    });
    return {
      ...stats,
      currentStreak: preference?.currentStreak,
      longestStreak: preference?.longestStreak,
      lastCompletedDate: preference?.lastCompletedDate?.toString() ?? null,
    };
  }

  async function overlap(
    first: TodoTarget,
    second: () => Promise<unknown>,
    whileBlocked?: () => Promise<void> | void,
  ) {
    const host = context.module.get<TransactionHost<DrizzleTransactionalAdapter>>(TransactionHost);
    const written = Promise.withResolvers<void>();
    const blocked = Promise.withResolvers<void>();
    // 두 번째 요청과 대조군이 첫 요청의 CLS 트랜잭션을 물려받지 않게 밖에서 연결한다.
    const secondRequest = written.promise.then(second);
    const control = blocked.promise.then(whileBlocked);
    const firstRequest = context.module.get(UnitOfWorkPort).run(async () => {
      await complete(first);
      written.resolve();
      await waitForBlockedQuery(host.tx);
      blocked.resolve();
      await control;
    });
    await Promise.all([firstRequest, secondRequest]);
  }

  it.each([
    { name: "전용 완료", finish: complete },
    {
      name: "날짜 수정과 완료",
      finish: (target: TodoTarget) =>
        context.module.get(EditTodoUseCase).execute({
          ...target,
          data: { endDate: TODAY.add({ days: 1 }), completed: true },
        }),
    },
    {
      name: "반복 전환과 완료",
      finish: (target: TodoTarget) =>
        context.module.get(EditTodoUseCase).execute({
          ...target,
          data: { completed: true },
          repeat: { frequency: "DAILY", end: { type: "COUNT", count: 2 } },
        }),
    },
  ])(
    "[$name] 마지막 두 할 일을 동시에 끝내도 다른 사용자의 순차 완료와 스트릭이 같다",
    async ({ finish }) => {
      // Given
      const owner = await createPair();
      const control = await createPair();

      // When
      await overlap(
        owner.first,
        () => finish(owner.second),
        async () => {
          await complete(control.first);
          await finish(control.second);
        },
      );

      // Then
      const serial = await progress(control.userId);
      expect(serial).toEqual({
        total: 2,
        completed: 2,
        currentStreak: 1,
        longestStreak: 1,
        lastCompletedDate: "2027-01-04",
      });
      expect(await progress(owner.userId)).toEqual(serial);
    },
  );

  it.each([
    {
      name: "완료 취소",
      reopen: (target: TodoTarget) =>
        context.module.get(SetTodoCompletedUseCase).execute({ ...target, completed: false }),
    },
    {
      name: "항목 추가",
      reopen: ({ id, userId, timezone }: TodoTarget) =>
        context.module.get(AddTodoItemUseCase).execute({
          todoId: id,
          userId,
          title: "추가 항목",
          timezone,
        }),
    },
  ])(
    "[$name] 마지막 완료와 겹쳐 다른 할 일을 다시 열면 오늘 스트릭만 취소한다",
    async ({ reopen }) => {
      // Given
      const { first, second, userId } = await createPair();
      await complete(second);

      // When
      await overlap(first, () => reopen(second));

      // Then
      expect(await progress(userId)).toEqual({
        total: 2,
        completed: 1,
        currentStreak: 0,
        longestStreak: 1,
        lastCompletedDate: null,
      });
    },
  );

  it("잠금을 기다리다 서울 자정을 넘긴 수정은 저장된 시간대의 새 날짜로 센다", async () => {
    // Given
    const tomorrow = TODAY.add({ days: 1 });
    const { first, second, userId } = await createPair(tomorrow);

    // When
    await overlap(
      first,
      () =>
        context.module.get(EditTodoUseCase).execute({
          ...second,
          timezone: "UTC",
          data: { completed: true },
        }),
      () => clock.advanceBy({ seconds: 1 }),
    );

    // Then
    expect(await progress(userId, tomorrow)).toEqual({
      total: 1,
      completed: 1,
      currentStreak: 2,
      longestStreak: 2,
      lastCompletedDate: "2027-01-05",
    });
  });
});
