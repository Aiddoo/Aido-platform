import { omit } from "es-toolkit";

import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import type { NudgeAvailabilityTodo } from "#api/modules/social/nudges/application/ports/nudge-availability.reader.port";
import { DrizzleNudgeAvailabilityReader } from "#api/modules/social/nudges/infrastructure/persistence/drizzle-nudge-availability.reader";
import { requireRecord } from "#api/platform/database/database-error.util";
import { nudge, todo, todoCategory, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import {
  NUDGE_FIXTURE_NOW,
  NUDGE_FIXTURE_OTHER_USER_ID,
  NUDGE_FIXTURE_RECEIVER_ID,
  NUDGE_FIXTURE_SENDER_ID,
  NUDGE_FIXTURE_TODAY,
} from "#test/fixtures/social/nudge.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const SENDER_ID = UserId.reconstitute(NUDGE_FIXTURE_SENDER_ID);
const OTHER_VIEWER_ID = UserId.reconstitute(NUDGE_FIXTURE_OTHER_USER_ID);

describe("DrizzleNudgeAvailabilityReader (실제 PostgreSQL)", () => {
  const statements: string[] = [];
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let reader: DrizzleNudgeAvailabilityReader;

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) => createTestClient(url, {}, (statement) => statements.push(statement)),
    });
    client = await database.start();
    reader = new DrizzleNudgeAvailabilityReader(
      createDatabaseTransactionFixture(client).transactionHost,
    );
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: NUDGE_FIXTURE_SENDER_ID }),
        createUserRowFixture({ id: NUDGE_FIXTURE_RECEIVER_ID }),
        createUserRowFixture({ id: NUDGE_FIXTURE_OTHER_USER_ID }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  async function givenTodayTodos(count: number): Promise<NudgeAvailabilityTodo[]> {
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId: NUDGE_FIXTURE_RECEIVER_ID }), ["id"]))
      .returning({ id: todoCategory.id });
    const categoryId = requireRecord(category).id;
    const rows = await client
      .insert(todo)
      .values(
        Array.from({ length: count }, (_, sortOrder) =>
          omit(
            createTodoRowFixture({
              userId: NUDGE_FIXTURE_RECEIVER_ID,
              categoryId,
              startDate: NUDGE_FIXTURE_TODAY,
              sortOrder,
            }),
            ["id"],
          ),
        ),
      )
      .returning({ id: todo.id });
    return rows.map((row) => ({
      todoId: TodoId.reconstitute(row.id),
      completed: false,
      startDate: NUDGE_FIXTURE_TODAY,
      endDate: null,
    }));
  }

  async function givenNudge(
    senderId: UserId,
    target: NudgeAvailabilityTodo,
    createdAt: Temporal.Instant,
  ): Promise<void> {
    await client.insert(nudge).values({
      senderId: senderId.value,
      receiverId: NUDGE_FIXTURE_RECEIVER_ID,
      todoId: target.todoId.value,
      createdAt,
    });
  }

  it("같은 할 일을 보는 두 사람에게 저마다 자기가 마지막으로 보낸 콕부터 센 상태를 준다", async () => {
    // Given
    const todos = await givenTodayTodos(2);
    const nudged = requireRecord(todos[0]);
    await givenNudge(SENDER_ID, nudged, NUDGE_FIXTURE_NOW.subtract({ hours: 30 }));
    await givenNudge(SENDER_ID, nudged, NUDGE_FIXTURE_NOW.subtract({ hours: 2 }));
    await givenNudge(OTHER_VIEWER_ID, nudged, NUDGE_FIXTURE_NOW.subtract({ hours: 24 }));
    const query = { todos, today: NUDGE_FIXTURE_TODAY, now: NUDGE_FIXTURE_NOW };

    // When
    const sender = await reader.listForTodos({ ...query, senderId: SENDER_ID });
    const other = await reader.listForTodos({ ...query, senderId: OTHER_VIEWER_ID });

    // Then
    expect(sender).toEqual([
      { state: "SENT", availableAt: NUDGE_FIXTURE_NOW.add({ hours: 22 }) },
      { state: "AVAILABLE", availableAt: null },
    ]);
    expect(other).toEqual([
      { state: "AVAILABLE", availableAt: null },
      { state: "AVAILABLE", availableAt: null },
    ]);
  });

  it.each([{ count: 1 }, { count: 50 }])(
    "할 일이 [$count]개여도 한 문장으로 읽는다",
    async ({ count }) => {
      // Given
      const todos = await givenTodayTodos(count);
      statements.length = 0;

      // When
      const availabilities = await reader.listForTodos({
        senderId: SENDER_ID,
        todos,
        today: NUDGE_FIXTURE_TODAY,
        now: NUDGE_FIXTURE_NOW,
      });

      // Then
      expect(availabilities).toHaveLength(count);
      expect(statements).toHaveLength(1);
    },
  );
});
