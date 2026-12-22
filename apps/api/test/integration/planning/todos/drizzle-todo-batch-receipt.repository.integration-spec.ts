import { DrizzleTodoBatchReceiptRepository } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-batch-receipt.repository";
import { user } from "#api/platform/database/schema/index";
import { describeTodoBatchReceiptRepositoryContract } from "#test/contracts/planning/todo-batch-receipt-repository.contract";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleTodoBatchReceiptRepository (실제 PostgreSQL)", () => {
  const database = new TestDatabase();
  let client: TestDatabaseClient;

  beforeAll(async () => {
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: TODO_FIXTURE_USER_ID, userTag: "BATCHRC1" }),
        createUserRowFixture({ id: TODO_FIXTURE_OTHER_USER_ID, userTag: "BATCHRC2" }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  describeTodoBatchReceiptRepositoryContract(
    async () =>
      new DrizzleTodoBatchReceiptRepository(
        createDatabaseTransactionFixture(client).transactionHost,
      ),
  );
});
