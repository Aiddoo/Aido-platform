import { eq, sql } from "drizzle-orm";
import { omit } from "es-toolkit";
import { ZodError } from "zod";

import { TodoImportId } from "#api/modules/planning/todo-imports/domain/todo-import-id.vo";
import { DrizzleTodoImportItemRepository } from "#api/modules/planning/todo-imports/infrastructure/persistence/drizzle-todo-import-item.repository";
import { DrizzleTodoImportLinkRepository } from "#api/modules/planning/todo-imports/infrastructure/persistence/drizzle-todo-import-link.repository";
import { DrizzleTodoImportRepository } from "#api/modules/planning/todo-imports/infrastructure/persistence/drizzle-todo-import.repository";
import { requireRecord } from "#api/platform/database/database-error.util";
import {
  todo,
  todoCategory,
  todoImport as todoImportTable,
  user,
} from "#api/platform/database/schema/index";
import { describeTodoImportItemRepositoryContract } from "#test/contracts/planning/todo-import-item-repository.contract";
import { describeTodoImportLinkRepositoryContract } from "#test/contracts/planning/todo-import-link-repository.contract";
import { describeTodoImportRepositoryContract } from "#test/contracts/planning/todo-import-repository.contract";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoImportFixture,
  createTodoImportItemFixture,
  TODO_IMPORT_FIXTURE_COLLECTION_KEY,
  TODO_IMPORT_FIXTURE_NOW,
  TODO_IMPORT_FIXTURE_OTHER_USER_ID,
  TODO_IMPORT_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo-import.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("가져오기 Drizzle 저장소 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: TODO_IMPORT_FIXTURE_USER_ID, userTag: "IMPORT01" }),
        createUserRowFixture({ id: TODO_IMPORT_FIXTURE_OTHER_USER_ID, userTag: "IMPORT02" }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  function transactionHost() {
    return createDatabaseTransactionFixture(client).transactionHost;
  }

  async function seedImport() {
    const todoImport = createTodoImportFixture();
    await new DrizzleTodoImportRepository(transactionHost()).save(todoImport);
    return todoImport.id;
  }

  async function seedTodo(userId: string, categoryId: number): Promise<number> {
    const [row] = await client
      .insert(todo)
      .values(omit(createTodoRowFixture({ userId, categoryId }), ["id"]))
      .returning({ id: todo.id });
    if (row == null) {
      throw new Error("todo seed failed");
    }
    return row.id;
  }

  it("확정 전의 새 카테고리는 null로 읽고 확정할 때 다른 저장값을 유지한다", async () => {
    // Given
    const repository = new DrizzleTodoImportRepository(transactionHost());
    const target = {
      kind: "NEW_CATEGORY",
      targetKey: "work",
      name: "업무",
      color: "#112233",
      categoryId: null,
      extra: "기존 대상 값",
    } as const;
    const collection = {
      collectionKey: TODO_IMPORT_FIXTURE_COLLECTION_KEY,
      targetKey: "work",
      expectedItemCount: 10,
      extra: "기존 캘린더 값",
    };
    const todoImport = createTodoImportFixture({ targets: [target], collections: [collection] });
    await repository.save(todoImport);

    // When
    const restored = requireRecord(await repository.findById(todoImport.id));
    const before = restored.findCategoryIdOf(collection.collectionKey);
    restored.commit({
      createdCategoryIds: new Map([["work", 42]]),
      now: TODO_IMPORT_FIXTURE_NOW,
    });
    await repository.save(restored);

    // Then
    expect(before).toBeNull();
    const saved = requireRecord(await repository.findById(todoImport.id));
    expect(saved.findCategoryIdOf(collection.collectionKey)).toBe(42);
    expect(saved.toPrimitives().targets).toEqual([{ ...target, categoryId: 42 }]);
    expect(saved.toPrimitives().collections).toEqual([collection]);
  });

  it.each([
    {
      field: "targets",
      value: [{ kind: "EXISTING_CATEGORY", targetKey: "work", categoryId: null }],
    },
    {
      field: "collections",
      value: [
        {
          collectionKey: TODO_IMPORT_FIXTURE_COLLECTION_KEY,
          targetKey: "work",
          expectedItemCount: "10",
        },
      ],
    },
  ] as const)("손상된 [$field] 값을 빈 목록으로 복원하지 않는다", async ({ field, value }) => {
    // Given
    const repository = new DrizzleTodoImportRepository(transactionHost());
    const id = await seedImport();
    const raw = sql`${JSON.stringify(value)}::jsonb`;
    await client
      .update(todoImportTable)
      .set(field === "targets" ? { targets: raw } : { collections: raw })
      .where(eq(todoImportTable.id, id.value));

    // When
    const result = repository.findById(id);

    // Then
    await expect(result).rejects.toThrow(ZodError);
    const [stored] = await client
      .select()
      .from(todoImportTable)
      .where(eq(todoImportTable.id, id.value));
    expect(stored?.[field]).toEqual(value);
  });

  it("끝난 지 오래된 가져오기의 임시 일정만 limit개씩 지운다", async () => {
    // Given
    const imports = new DrizzleTodoImportRepository(transactionHost());
    const items = new DrizzleTodoImportItemRepository(transactionHost());
    const cutoff = TODO_IMPORT_FIXTURE_NOW;
    const ended = createTodoImportFixture({
      id: TodoImportId.generate().value,
      idempotencyKey: "ended",
      status: "COMPLETED",
      updatedAt: cutoff.subtract({ hours: 1 }),
    });
    const running = createTodoImportFixture({
      id: TodoImportId.generate().value,
      status: "RUNNING",
      updatedAt: cutoff.subtract({ hours: 1 }),
    });
    await imports.save(ended);
    await imports.save(running);
    const seeds = Array.from({ length: 5 }, (_, index) => `item-${index}`);
    await items.insertMany(
      ended.id,
      seeds.map((seed) => createTodoImportItemFixture(seed)),
    );
    await items.insertMany(
      running.id,
      seeds.map((seed) => createTodoImportItemFixture(seed)),
    );

    // When
    const first = await items.deleteOfImportsEndedBefore(cutoff, 3);
    const second = await items.deleteOfImportsEndedBefore(cutoff, 3);
    const third = await items.deleteOfImportsEndedBefore(cutoff, 3);

    // Then
    expect([first, second, third]).toEqual([3, 2, 0]);
    expect(await items.listPending(running.id, 10)).toHaveLength(5);
  });

  describeTodoImportRepositoryContract(
    async () => new DrizzleTodoImportRepository(transactionHost()),
  );

  describeTodoImportItemRepositoryContract(async () => ({
    items: new DrizzleTodoImportItemRepository(transactionHost()),
    importId: await seedImport(),
  }));

  describeTodoImportLinkRepositoryContract(async () => {
    const [mine, others] = await client
      .insert(todoCategory)
      .values([
        omit(createTodoCategoryRowFixture({ userId: TODO_IMPORT_FIXTURE_USER_ID }), ["id"]),
        omit(createTodoCategoryRowFixture({ userId: TODO_IMPORT_FIXTURE_OTHER_USER_ID }), ["id"]),
      ])
      .returning({ id: todoCategory.id });
    if (mine == null || others == null) {
      throw new Error("category seed failed");
    }
    return {
      links: new DrizzleTodoImportLinkRepository(transactionHost()),
      importId: await seedImport(),
      todoIds: [
        await seedTodo(TODO_IMPORT_FIXTURE_USER_ID, mine.id),
        await seedTodo(TODO_IMPORT_FIXTURE_USER_ID, mine.id),
        await seedTodo(TODO_IMPORT_FIXTURE_USER_ID, mine.id),
        await seedTodo(TODO_IMPORT_FIXTURE_OTHER_USER_ID, others.id),
      ],
    };
  });
});
