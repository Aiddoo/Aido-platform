import { omit } from "es-toolkit";

import { DrizzleReminderNudgeAvailabilityReader } from "#api/modules/social/reminder-nudges/infrastructure/persistence/drizzle-reminder-nudge-availability.reader";
import { requireRecord } from "#api/platform/database/database-error.util";
import { reminderNudge, todo, todoCategory, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import {
  REMINDER_NUDGE_FIXTURE_NOW,
  REMINDER_NUDGE_FIXTURE_OTHER_USER_ID,
  REMINDER_NUDGE_FIXTURE_SENDER_ID,
  REMINDER_NUDGE_FIXTURE_TODAY,
} from "#test/fixtures/social/reminder-nudge.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const SENDER_ID = UserId.reconstitute(REMINDER_NUDGE_FIXTURE_SENDER_ID);
const OTHER_VIEWER_ID = UserId.reconstitute(REMINDER_NUDGE_FIXTURE_OTHER_USER_ID);
const NOW = REMINDER_NUDGE_FIXTURE_NOW;
const TODAY = REMINDER_NUDGE_FIXTURE_TODAY;
const AVAILABLE = { state: "AVAILABLE", availableAt: null };
const UNAVAILABLE = { state: "UNAVAILABLE", availableAt: null };

interface TodoPeriod {
  readonly startDate: Temporal.PlainDate;
  readonly endDate: Temporal.PlainDate | null;
}

describe("DrizzleReminderNudgeAvailabilityReader (실제 PostgreSQL)", () => {
  const statements: string[] = [];
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let reader: DrizzleReminderNudgeAvailabilityReader;

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) => createTestClient(url, {}, (statement) => statements.push(statement)),
    });
    client = await database.start();
    reader = new DrizzleReminderNudgeAvailabilityReader(
      createDatabaseTransactionFixture(client).transactionHost,
    );
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: REMINDER_NUDGE_FIXTURE_SENDER_ID }),
        createUserRowFixture({ id: REMINDER_NUDGE_FIXTURE_OTHER_USER_ID }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  async function givenFriends(count: number): Promise<UserId[]> {
    const rows = await client
      .insert(user)
      .values(
        Array.from({ length: count }, (_, index) =>
          createUserRowFixture({ id: `cfriend${String(index).padStart(18, "0")}` }),
        ),
      )
      .returning({ id: user.id });
    return rows.map((row) => UserId.reconstitute(row.id));
  }

  async function givenTodo(owner: UserId, period: TodoPeriod): Promise<void> {
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId: owner.value }), ["id"]))
      .returning({ id: todoCategory.id });
    await client.insert(todo).values(
      omit(
        createTodoRowFixture({
          userId: owner.value,
          categoryId: requireRecord(category).id,
          ...period,
        }),
        ["id"],
      ),
    );
  }

  it("오늘에 걸친 할 일이 있는 사람과 친구가 아닌 사람에게는 보낼 수 없다", async () => {
    // Given
    const friends = await givenFriends(6);
    const periods: readonly TodoPeriod[] = [
      { startDate: TODAY, endDate: null },
      { startDate: TODAY.subtract({ days: 2 }), endDate: TODAY },
      { startDate: TODAY, endDate: TODAY.add({ days: 2 }) },
      { startDate: TODAY.subtract({ days: 1 }), endDate: null },
      { startDate: TODAY.add({ days: 1 }), endDate: TODAY.add({ days: 2 }) },
    ];
    for (const [index, period] of periods.entries()) {
      await givenTodo(requireRecord(friends[index]), period);
    }

    // When
    const availabilities = await reader.listForReceivers({
      senderId: SENDER_ID,
      receivers: friends.map((userId, index) => ({ userId, isFriend: index !== 5 })),
      today: TODAY,
      now: NOW,
    });

    // Then
    expect(availabilities).toEqual([
      UNAVAILABLE,
      UNAVAILABLE,
      UNAVAILABLE,
      AVAILABLE,
      AVAILABLE,
      UNAVAILABLE,
    ]);
  });

  it("같은 친구를 보는 두 사람에게 저마다 자기가 마지막으로 보낸 콕부터 센 상태를 준다", async () => {
    // Given
    const [friend] = await givenFriends(1);
    const receiverId = requireRecord(friend);
    await client.insert(reminderNudge).values(
      [
        { senderId: SENDER_ID.value, createdAt: NOW.subtract({ hours: 5 }) },
        { senderId: SENDER_ID.value, createdAt: NOW.subtract({ minutes: 59, seconds: 59 }) },
        { senderId: OTHER_VIEWER_ID.value, createdAt: NOW.subtract({ hours: 1 }) },
      ].map((row) => ({ ...row, receiverId: receiverId.value })),
    );
    const query = { receivers: [{ userId: receiverId, isFriend: true }], today: TODAY, now: NOW };

    // When
    const sender = await reader.listForReceivers({ ...query, senderId: SENDER_ID });
    const other = await reader.listForReceivers({ ...query, senderId: OTHER_VIEWER_ID });

    // Then
    expect(sender).toEqual([{ state: "SENT", availableAt: NOW.add({ seconds: 1 }) }]);
    expect(other).toEqual([AVAILABLE]);
  });

  it.each([{ count: 1 }, { count: 50 }])(
    "친구가 [$count]명이어도 두 문장으로 읽는다",
    async ({ count }) => {
      // Given
      const friends = await givenFriends(count);
      statements.length = 0;

      // When
      const availabilities = await reader.listForReceivers({
        senderId: SENDER_ID,
        receivers: friends.map((userId) => ({ userId, isFriend: true })),
        today: TODAY,
        now: NOW,
      });

      // Then
      expect(availabilities).toHaveLength(count);
      expect(statements).toHaveLength(2);
    },
  );
});
