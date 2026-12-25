import { SessionId } from "#api/modules/identity/sessions/domain/session-id.vo";
import { DrizzleSessionAuthenticationReader } from "#api/modules/identity/sessions/infrastructure/persistence/drizzle-session-authentication.reader";
import { session, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  AUTH_FIXTURE_NOW,
  AUTH_FIXTURE_SESSION_ID,
  AUTH_FIXTURE_USER_ID,
} from "#test/fixtures/identity/session.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleSessionAuthenticationReader (실제 PostgreSQL)", () => {
  const statements: string[] = [];
  const database = new TestDatabase({
    createClient: (url) => createTestClient(url, { max: 5 }, (query) => statements.push(query)),
  });
  let client: TestDatabaseClient;
  let reader: DrizzleSessionAuthenticationReader;

  beforeAll(async () => {
    client = await database.start();
    reader = new DrizzleSessionAuthenticationReader(
      createDatabaseTransactionFixture(client).transactionHost,
    );
  });

  beforeEach(async () => {
    await database.cleanup();
  });

  afterAll(async () => {
    await database.stop();
  });

  it("세션의 만료·폐기 시각과 주인의 상태·탈퇴 시각을 쿼리 하나로 읽는다", async () => {
    // Given
    const expiresAt = Temporal.Instant.from("2026-11-17T00:00:00.123Z");
    const revokedAt = Temporal.Instant.from("2026-11-11T00:00:00.456Z");
    const deletedAt = Temporal.Instant.from("2026-11-12T00:00:00.789Z");
    await client
      .insert(user)
      .values(createUserRowFixture({ id: AUTH_FIXTURE_USER_ID, status: "SUSPENDED", deletedAt }));
    await client.insert(session).values({
      id: AUTH_FIXTURE_SESSION_ID,
      userId: AUTH_FIXTURE_USER_ID,
      refreshTokenHash: "current-hash",
      tokenFamily: "token-family",
      deviceFingerprint: "Aido/1.19.0",
      ipAddress: "127.0.0.1",
      userAgent: "Aido/1.19.0",
      expiresAt,
      revokedAt,
      updatedAt: AUTH_FIXTURE_NOW,
    });
    statements.length = 0;

    // When
    const found = await reader.findById(SessionId.reconstitute(AUTH_FIXTURE_SESSION_ID));

    // Then
    expect(found).toEqual({
      userId: UserId.reconstitute(AUTH_FIXTURE_USER_ID),
      expiresAt,
      revokedAt,
      userStatus: "SUSPENDED",
      userDeletedAt: deletedAt,
    });
    expect(statements).toHaveLength(1);
  });

  it("없는 세션이면 null이다", async () => {
    // When
    const found = await reader.findById(SessionId.reconstitute(AUTH_FIXTURE_SESSION_ID));

    // Then
    expect(found).toBeNull();
  });
});
