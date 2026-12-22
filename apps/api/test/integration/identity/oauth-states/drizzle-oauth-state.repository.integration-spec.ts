import { OAuthState } from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import { DrizzleOAuthStateRepository } from "#api/modules/identity/oauth-states/infrastructure/persistence/drizzle-oauth-state.repository";
import { oAuthState } from "#api/platform/database/schema/index";
import { EncryptionService } from "#api/platform/encryption/encryption.service";
import { describeOAuthStateRepositoryContract } from "#test/contracts/identity/oauth-state-repository.contract";
import { createOAuthLoginResultFixture } from "#test/fixtures/identity/auth-credential.fixture";
import { AUTH_FIXTURE_NOW } from "#test/fixtures/identity/session.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleOAuthStateRepository (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
  });

  afterAll(async () => {
    await database.stop();
  });

  const encryption = new EncryptionService({
    key: "test-token-encryption-key-minimum-32-characters-long",
    salt: undefined,
  });

  function createRepository(): DrizzleOAuthStateRepository {
    const { transactionHost } = createDatabaseTransactionFixture(client);
    return new DrizzleOAuthStateRepository(transactionHost, encryption);
  }

  describeOAuthStateRepositoryContract(async () => createRepository());

  it("교환 토큰은 암호문으로 저장한다", async () => {
    // Given
    const repository = createRepository();
    await repository.save(
      OAuthState.create({
        id: await repository.nextId(),
        state: "encrypted-state",
        provider: "GOOGLE",
        redirectUri: "aido://auth/callback",
        mode: null,
        initiatingUserId: null,
        codeChallenge: null,
        now: AUTH_FIXTURE_NOW,
      }),
    );
    const created = await repository.findByState("encrypted-state", AUTH_FIXTURE_NOW);
    if (created == null) {
      throw new Error("OAuth state가 없다");
    }

    // When
    created.completeLogin(
      "exchange-code",
      createOAuthLoginResultFixture({
        accessToken: "plain-access",
        refreshToken: "plain-refresh",
      }),
    );
    await repository.save(created);
    const [row] = await client.select().from(oAuthState);

    // Then
    expect(row?.accessToken).not.toBe("plain-access");
    expect(row?.refreshToken).not.toBe("plain-refresh");
  });
});
