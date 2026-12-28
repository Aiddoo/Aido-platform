import { eq, sql } from "drizzle-orm";
import { omit } from "es-toolkit";
import { assert } from "vitest";

import { DrizzleTodoReadRepository } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-read.repository";
import {
  todo,
  todoCategory,
  todoItem,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";
import { waitForBlockedQuery } from "#test/setup/wait-for-blocked-query";

describe("할 일 목록 커서 (실제 PostgreSQL)", () => {
  const database = new TestDatabase();
  let client: TestDatabaseClient;
  let repository: DrizzleTodoReadRepository;

  beforeAll(async () => {
    client = await database.start();
    const { transactionHost } = createDatabaseTransactionFixture(client);
    repository = new DrizzleTodoReadRepository(transactionHost);
  }, 60_000);

  beforeEach(async () => {
    await database.cleanup();
  });

  afterAll(async () => {
    await database.stop();
  });

  async function givenOwnerWithPublicTodos(userTag: string, count: number) {
    const owner = createUserRowFixture({
      id: createEntityId(),
      email: `${userTag.toLowerCase()}@example.com`,
      userTag,
    });
    await client.insert(userTable).values(owner);
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId: owner.id, sortOrder: 0 }), ["id"]))
      .returning();
    if (category == null) {
      throw new Error("카테고리 fixture 누락");
    }
    const todos = await client
      .insert(todo)
      .values(
        Array.from({ length: count }, (_, index) => ({
          ...omit(
            createTodoRowFixture({ userId: owner.id, categoryId: category.id, sortOrder: index }),
            ["id"],
          ),
          visibility: "PUBLIC" as const,
        })),
      )
      .returning({ id: todo.id });
    return {
      userId: UserId.reconstitute(owner.id),
      categoryId: category.id,
      todoIds: todos.map(({ id }) => id),
    };
  }

  async function changeBeforeHydration<T>(
    read: () => Promise<T>,
    todoId: number,
    changes: Partial<typeof todo.$inferInsert>,
  ) {
    const locked = Promise.withResolvers<void>();
    const writing = client.transaction(async (transaction) => {
      // 하위 항목을 읽는 문장만 기다리게 해 본문을 가져오기 직전에 변경을 커밋한다.
      await transaction.execute(sql`LOCK TABLE ${todoItem} IN ACCESS EXCLUSIVE MODE`);
      locked.resolve();
      await waitForBlockedQuery(transaction);
      await transaction.update(todo).set(changes).where(eq(todo.id, todoId));
    });
    const [page] = await Promise.all([locked.promise.then(read), writing]);
    return page;
  }

  it("자기 할 일 id 커서는 그 다음부터 이어 읽는다", async () => {
    // Given
    const owner = await givenOwnerWithPublicTodos("CURSORA1", 3);

    // When
    const page = await repository.listByUserId({
      userId: owner.userId,
      cursor: owner.todoIds[0],
      size: 10,
    });

    // Then
    expect(page.map(({ id }) => id)).toEqual(owner.todoIds.slice(1));
  });

  it("다른 사용자의 할 일 id를 커서로 주면 없는 커서처럼 빈 목록이다", async () => {
    // Given
    const owner = await givenOwnerWithPublicTodos("CURSORA1", 3);
    const stranger = await givenOwnerWithPublicTodos("CURSORB1", 1);

    // When
    const own = await repository.listByUserId({
      userId: owner.userId,
      cursor: stranger.todoIds[0],
      size: 10,
    });
    const friend = await repository.listPublicTodosByUserId({
      friendUserId: owner.userId,
      cursor: stranger.todoIds[0],
      size: 10,
    });
    const unknown = await repository.listByUserId({
      userId: owner.userId,
      cursor: 2_147_483_647,
      size: 10,
    });

    // Then
    expect(own).toEqual([]);
    expect(friend).toEqual([]);
    expect(unknown).toEqual([]);
  });

  it("친구 목록을 읽는 사이 비공개가 된 할 일은 빼고 커서 다음 공개 행을 한 개 더 읽는다", async () => {
    // Given
    const owner = await givenOwnerWithPublicTodos("CURSORA1", 5);
    const [cursor, hidden, tieFirst, last, tieSecond] = owner.todoIds;
    assert.isDefined(cursor);
    assert.isDefined(hidden);
    assert.isDefined(tieSecond);
    await client.update(todo).set({ sortOrder: 2 }).where(eq(todo.id, tieSecond));

    // When
    const page = await changeBeforeHydration(
      () =>
        repository.listPublicTodosByUserId({
          friendUserId: owner.userId,
          cursor,
          size: 2,
        }),
      hidden,
      { visibility: "PRIVATE" },
    );

    // Then
    expect(page.map(({ id }) => id)).toEqual([tieFirst, tieSecond, last]);
  });

  it("내 목록을 읽는 사이 소유자가 바뀐 할 일은 빼고 다음 행까지 읽는다", async () => {
    // Given
    const owner = await givenOwnerWithPublicTodos("CURSORA1", 4);
    const other = await givenOwnerWithPublicTodos("CURSORB1", 1);
    const [moving] = owner.todoIds;
    assert.isDefined(moving);

    // When
    const page = await changeBeforeHydration(
      () => repository.listByUserId({ userId: owner.userId, size: 2 }),
      moving,
      { userId: other.userId.value, categoryId: other.categoryId },
    );

    // Then
    expect(page.map(({ id }) => id)).toEqual(owner.todoIds.slice(1));
  });
});
