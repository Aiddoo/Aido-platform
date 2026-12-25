import { ne, sql } from "drizzle-orm";

import type { UserSearchCriteria } from "#api/modules/identity/users/application/ports/user-search.reader.port";
import { DrizzleUserSearchReader } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user-search.reader";
import type { UserExclusionCondition } from "#api/modules/identity/users/infrastructure/persistence/user-conditions.query-fragment";
import { user, userProfile } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const SEARCHER_ID = "csearch000000000000000001";
const FIRST_MATCH_ID = "csearch000000000000000002";
const SECOND_MATCH_ID = "csearch000000000000000003";
const DELETED_MATCH_ID = "csearch000000000000000004";
const LOCKED_MATCH_ID = "csearch000000000000000005";

function criteriaExcluding(
  exclusion: UserExclusionCondition,
): UserSearchCriteria<UserExclusionCondition> {
  return {
    tag: "KIM",
    name: "kim",
    searcherId: UserId.reconstitute(SEARCHER_ID),
    exclusion,
  };
}

describe("DrizzleUserSearchReader (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let reader: DrizzleUserSearchReader;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
    reader = new DrizzleUserSearchReader(createDatabaseTransactionFixture(client).transactionHost);
  });

  beforeEach(async () => {
    await database.cleanup();
    await client.insert(user).values([
      createUserRowFixture({ id: SEARCHER_ID, userTag: "KIMS0001" }),
      createUserRowFixture({ id: FIRST_MATCH_ID, userTag: "KIMA0002" }),
      createUserRowFixture({ id: SECOND_MATCH_ID, userTag: "KIMB0003" }),
      createUserRowFixture({
        id: DELETED_MATCH_ID,
        userTag: "KIMD0004",
        deletedAt: Temporal.Instant.from("2026-10-01T00:00:00Z"),
      }),
      createUserRowFixture({ id: LOCKED_MATCH_ID, userTag: "KIML0005", status: "LOCKED" }),
      createUserRowFixture({ userTag: "ZZZZ0006" }),
    ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  it("탈퇴 대기·비활성 사용자와 검색한 본인은 결과와 개수에서 빠진다", async () => {
    // Given
    const criteria = criteriaExcluding(() => sql`true`);

    // When
    const [{ matches, totalCount }, count] = await Promise.all([
      reader.searchFirstPage({ criteria, limit: 10 }),
      reader.countActiveUsers(criteria),
    ]);

    // Then
    expect(matches.map((match) => [match.user.userId.value, match.rank])).toEqual([
      [FIRST_MATCH_ID, 1],
      [SECOND_MATCH_ID, 1],
    ]);
    expect([totalCount, count]).toEqual([2, 2]);
  });

  it("부르는 쪽이 넘긴 제외 조건에 걸린 사용자는 결과와 개수에서 빠진다", async () => {
    // Given
    const criteria = criteriaExcluding((userIdColumn) => ne(userIdColumn, FIRST_MATCH_ID));

    // When
    const [{ matches, totalCount }, count] = await Promise.all([
      reader.searchFirstPage({ criteria, limit: 10 }),
      reader.countActiveUsers(criteria),
    ]);

    // Then
    expect(matches.map((match) => match.user.userId.value)).toEqual([SECOND_MATCH_ID]);
    expect([totalCount, count]).toEqual([1, 1]);
  });

  it("첫 쪽의 전체 수는 자른 결과 수가 아니라 찾은 사람 수이고, 없으면 0이다", async () => {
    // Given
    const criteria = criteriaExcluding(() => sql`true`);

    // When
    const [cut, none] = await Promise.all([
      reader.searchFirstPage({ criteria, limit: 1 }),
      reader.searchFirstPage({
        criteria: { ...criteria, tag: "NOBODY", name: "nobody" },
        limit: 1,
      }),
    ]);

    // Then
    expect(cut.matches.map((match) => match.user.userId.value)).toEqual([FIRST_MATCH_ID]);
    expect(cut.totalCount).toBe(2);
    expect(none).toEqual({ matches: [], totalCount: 0 });
  });

  it("검색어의 %와 _는 와일드카드가 아니라 글자 그대로 찾는다", async () => {
    // Given
    await client.insert(userProfile).values({
      userId: FIRST_MATCH_ID,
      name: "100%_김",
    });
    const fragments = ["%", "_", "100%_"];

    // When
    const results = await Promise.all(
      fragments.map(async (fragment) => {
        const criteria = {
          ...criteriaExcluding(() => sql`true`),
          tag: fragment,
          name: fragment,
        };
        const { matches, totalCount } = await reader.searchFirstPage({ criteria, limit: 10 });
        return {
          ranks: matches.map((match) => [match.user.userId.value, match.rank]),
          count: totalCount,
        };
      }),
    );

    // Then
    expect(results).toEqual([
      { ranks: [[FIRST_MATCH_ID, 3]], count: 1 },
      { ranks: [[FIRST_MATCH_ID, 3]], count: 1 },
      { ranks: [[FIRST_MATCH_ID, 2]], count: 1 },
    ]);
  });
});
