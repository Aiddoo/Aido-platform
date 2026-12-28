import { ListWeeklyAchievementsUseCase } from "#api/modules/insights/weekly-achievements/application/use-cases/list-weekly-achievements.use-case";
import { DrizzleWeeklyAchievementRepository } from "#api/modules/insights/weekly-achievements/infrastructure/persistence/drizzle-weekly-achievement.repository";
import { databaseSqlState } from "#api/platform/database/database-error.util";
import { user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { describeWeeklyAchievementRepositoryContract } from "#test/contracts/insights/weekly-achievement-repository.contract";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createWeeklyAchievementFixture,
  WEEKLY_ACHIEVEMENT_FIXTURE_NOW,
  WEEKLY_ACHIEVEMENT_FIXTURE_OTHER_USER_ID,
  WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID,
} from "#test/fixtures/insights/weekly-achievement.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleWeeklyAchievementRepository (실제 PostgreSQL)", () => {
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
        createUserRowFixture({ id: WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID }),
        createUserRowFixture({ id: WEEKLY_ACHIEVEMENT_FIXTURE_OTHER_USER_ID }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  function createRepository(): DrizzleWeeklyAchievementRepository {
    const { transactionHost } = createDatabaseTransactionFixture(client);
    return new DrizzleWeeklyAchievementRepository(transactionHost);
  }

  describeWeeklyAchievementRepositoryContract(async () => createRepository());

  it("재집계와 겹쳐도 다음 페이지와 완벽한 주 수는 같은 시점의 기록이다", async () => {
    // Given
    await createRepository().saveAll([
      createWeeklyAchievementFixture({ id: 1, week: 9, completedTodos: 0 }),
      createWeeklyAchievementFixture({ id: 2, week: 10, completedTodos: 0 }),
    ]);
    const started = Promise.withResolvers<void>();
    // 풀에 연결을 하나만 두어 첫 조회와 그 결과를 기다리는 후속 조회 사이에 갱신을 넣는다.
    const queued = createTestClient(database.getConnectionUri(), { max: 1 }, () =>
      started.resolve(),
    );
    try {
      const { transactionHost } = createDatabaseTransactionFixture(queued);
      const repository = new DrizzleWeeklyAchievementRepository(transactionHost);
      const list = new ListWeeklyAchievementsUseCase({
        weeklyAchievementRepository: repository,
        ownerTimezoneReader: { read: async () => "UTC" },
        clock: new FixedClock(WEEKLY_ACHIEVEMENT_FIXTURE_NOW),
      });
      const query = { userId: WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID, year: 2026, cursor: 10 };

      // When
      const reading = list.execute(query);
      await Promise.race([started.promise, reading]);
      await repository.saveAll([
        createWeeklyAchievementFixture({ id: 3, week: 9, completedTodos: 10 }),
      ]);
      const before = await reading;
      const after = await list.execute(query);

      // Then
      expect(before.page.items.map((week) => week.completedTodos)).toEqual([0]);
      expect(before.summary.perfectWeeks).toBe(0);
      expect(after.page.items.map((week) => week.completedTodos)).toEqual([10]);
      expect(after.summary.perfectWeeks).toBe(1);
    } finally {
      await queued.close();
    }
  });

  it("묶음 뒤쪽이 없는 사용자라 FK가 실패하면 앞쪽 기록도 남기지 않는다", async () => {
    // Given
    const repository = createRepository();
    const [firstId = 0, secondId = 0] = (await repository.nextIds(2)).map((id) => id.value);
    const achievements = [
      createWeeklyAchievementFixture({ id: firstId, week: 1 }),
      createWeeklyAchievementFixture({ id: secondId, week: 2, userId: "missing-user" }),
    ];

    // When
    const failure = await repository.saveAll(achievements).catch((error: unknown) => error);

    // Then
    expect(databaseSqlState(failure)).toBe("23503");
    expect(
      await repository.listThroughYear({
        userId: UserId.reconstitute(WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID),
        year: 2026,
      }),
    ).toEqual([]);
  });

  it("달성 시각은 ms 3자리 UTC로 저장하고 같은 Instant로 읽는다", async () => {
    // Given
    const repository = createRepository();
    const [id = 0] = (await repository.nextIds(1)).map((nextId) => nextId.value);
    const achievement = createWeeklyAchievementFixture({
      id,
      achievedAt: Temporal.Instant.from("2027-01-08T12:00:00.123Z"),
    });

    // When
    await repository.saveAll([achievement]);
    const found = await repository.findByWeek({
      userId: achievement.userId,
      isoWeek: achievement.isoWeek,
    });

    // Then
    expect(found?.toPrimitives()).toEqual(achievement.toPrimitives());
  });
});
