import { ProviderAccountId } from "#api/modules/identity/linked-accounts/domain/provider-account-id.vo";
import type { OAuthStateRepositoryPort } from "#api/modules/identity/oauth-states/application/ports/oauth-state.repository.port";
import { OAuthState } from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import { OAUTH_STATE_EXPIRY_MINUTES } from "#api/modules/identity/oauth-states/domain/oauth-states.constants";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createOAuthLoginResultFixture } from "#test/fixtures/identity/auth-credential.fixture";
import { AUTH_FIXTURE_NOW, AUTH_FIXTURE_USER_ID } from "#test/fixtures/identity/session.fixture";

const EXPIRES_AT = AUTH_FIXTURE_NOW.add({ minutes: 10 });
const CODE_CHALLENGE = "c".repeat(43);
const LOGIN_RESULT = createOAuthLoginResultFixture({ userName: "아이도", isNewUser: true });
const UNCHALLENGED_EXCHANGE = { codeVerifier: null, now: AUTH_FIXTURE_NOW };
let stateSequence = 0;

type NewOAuthStateParams = Omit<Parameters<typeof OAuthState.create>[0], "id" | "now">;

// 만료 시각을 정하려고 만든 시각을 유효 시간만큼 앞당긴다
async function insertState(
  repository: OAuthStateRepositoryPort,
  params: NewOAuthStateParams & { readonly expiresAt: Temporal.Instant },
): Promise<void> {
  const { expiresAt, ...creation } = params;
  await repository.save(
    OAuthState.create({
      ...creation,
      id: await repository.nextId(),
      now: expiresAt.subtract({ minutes: OAUTH_STATE_EXPIRY_MINUTES }),
    }),
  );
}

async function createState(
  repository: OAuthStateRepositoryPort,
  overrides: Partial<NewOAuthStateParams> = {},
): Promise<OAuthState> {
  stateSequence += 1;
  const state = `state-${stateSequence}`;
  await insertState(repository, {
    state,
    provider: "GOOGLE",
    redirectUri: "aido://auth/callback",
    mode: null,
    initiatingUserId: null,
    codeChallenge: null,
    expiresAt: EXPIRES_AT,
    ...overrides,
  });
  const created = await repository.findByState(overrides.state ?? state, AUTH_FIXTURE_NOW);
  if (created == null) {
    throw new Error("만든 OAuth state를 찾지 못했다");
  }
  return created;
}

async function saveLoginExchange(
  repository: OAuthStateRepositoryPort,
  state: OAuthState,
): Promise<string> {
  const exchangeCode = repository.generateExchangeCode();
  state.completeLogin(exchangeCode, LOGIN_RESULT);
  await repository.save(state);
  return exchangeCode;
}

async function findByCode(
  repository: OAuthStateRepositoryPort,
  exchangeCode: string,
): Promise<OAuthState> {
  const found = await repository.findByExchangeCode(exchangeCode, AUTH_FIXTURE_NOW);
  if (found == null) {
    throw new Error("교환 코드로 OAuth state를 찾지 못했다");
  }
  return found;
}

export function describeOAuthStateRepositoryContract(
  createRepository: () => Promise<OAuthStateRepositoryPort>,
): void {
  describe("OAuth state 저장소 계약", () => {
    it("만든 state는 만료 전까지 시작 정보와 함께 읽는다", async () => {
      // Given
      const repository = await createRepository();

      // When
      const created = await createState(repository, {
        provider: "KAKAO",
        redirectUri: "aido://auth/kakao",
        mode: "link",
        initiatingUserId: UserId.reconstitute(AUTH_FIXTURE_USER_ID),
        codeChallenge: CODE_CHALLENGE,
      });
      const atExpiry = await repository.findByState(created.state, EXPIRES_AT);

      // Then
      expect(created.toPrimitives()).toMatchObject({
        provider: "KAKAO",
        redirectUri: "aido://auth/kakao",
        mode: "link",
        initiatingUserId: AUTH_FIXTURE_USER_ID,
        codeChallenge: CODE_CHALLENGE,
        expiresAt: EXPIRES_AT,
        progress: { kind: "pending" },
      });
      expect(atExpiry).toBeNull();
    });

    it("모드·시작 사용자를 비우면 null로 읽는다", async () => {
      // Given
      const repository = await createRepository();

      // When
      const created = await createState(repository);

      // Then
      expect(created.toPrimitives()).toMatchObject({ mode: null, initiatingUserId: null });
    });

    it("로그인 교환 코드로 저장한 토큰을 평문으로 다시 읽는다", async () => {
      // Given
      const repository = await createRepository();
      const created = await createState(repository);

      // When
      const exchangeCode = await saveLoginExchange(repository, created);
      const found = await repository.findByExchangeCode(exchangeCode, AUTH_FIXTURE_NOW);

      // Then
      expect(found?.toPrimitives().progress).toEqual({
        kind: "loginReady",
        exchangeCode,
        login: LOGIN_RESULT,
      });
    });

    it("교환한 state 저장은 한 번만 성공하고 저장한 토큰을 지운다", async () => {
      // Given
      const repository = await createRepository();
      const created = await createState(repository);
      const exchangeCode = await saveLoginExchange(repository, created);
      const first = await findByCode(repository, exchangeCode);
      const stale = await findByCode(repository, exchangeCode);
      first.exchange(UNCHALLENGED_EXCHANGE);
      stale.exchange(UNCHALLENGED_EXCHANGE);

      // When
      const firstSaved = await repository.save(first);
      const staleSaved = await repository.save(stale);
      const byCode = await repository.findByExchangeCode(exchangeCode, AUTH_FIXTURE_NOW);
      const byState = await repository.findByState(created.state, AUTH_FIXTURE_NOW);

      // Then
      expect({ firstSaved, staleSaved, byCode }).toEqual({
        firstSaved: true,
        staleSaved: false,
        byCode: null,
      });
      expect(byState?.toPrimitives().progress).toEqual({
        kind: "exchanged",
        exchangeCode,
        exchangedAt: AUTH_FIXTURE_NOW,
      });
    });

    it("콜백이 다시 와 코드가 바뀌면 앞 코드로 읽은 교환은 저장하지 않는다", async () => {
      // Given
      const repository = await createRepository();
      const created = await createState(repository);
      const replacedCode = await saveLoginExchange(repository, created);
      const stale = await findByCode(repository, replacedCode);
      stale.exchange(UNCHALLENGED_EXCHANGE);
      const currentCode = await saveLoginExchange(repository, created);

      // When
      const staleSaved = await repository.save(stale);

      // Then
      const current = await findByCode(repository, currentCode);
      expect(staleSaved).toBe(false);
      expect(current.toPrimitives().progress.kind).toBe("loginReady");
      expect(await repository.findByExchangeCode(replacedCode, AUTH_FIXTURE_NOW)).toBeNull();
    });

    it("이미 교환한 행에는 늦게 끝난 콜백 결과를 쓰지 않는다", async () => {
      // Given
      const repository = await createRepository();
      const created = await createState(repository);
      const lateCallback = await repository.findByState(created.state, AUTH_FIXTURE_NOW);
      const exchangeCode = await saveLoginExchange(repository, created);
      const exchanged = await findByCode(repository, exchangeCode);
      exchanged.exchange(UNCHALLENGED_EXCHANGE);
      await repository.save(exchanged);
      lateCallback?.completeLogin("late-code", LOGIN_RESULT);

      // When
      const saved = lateCallback == null ? null : await repository.save(lateCallback);

      // Then
      const stored = await repository.findByState(created.state, AUTH_FIXTURE_NOW);
      expect(saved).toBe(false);
      expect(stored?.toPrimitives().progress).toMatchObject({ kind: "exchanged", exchangeCode });
    });

    it("연결 교환은 공급자 계정 id를 남긴다", async () => {
      // Given
      const repository = await createRepository();
      const created = await createState(repository, { mode: "link" });
      const exchangeCode = repository.generateExchangeCode();
      created.completeLink(exchangeCode, ProviderAccountId.reconstitute("google-account"));
      await repository.save(created);

      // When
      const found = await findByCode(repository, exchangeCode);

      // Then
      expect(found.toPrimitives().progress).toEqual({
        kind: "linkReady",
        exchangeCode,
        providerAccountId: "google-account",
      });
    });

    it("교환 코드는 만들 때마다 다르다", async () => {
      // Given
      const repository = await createRepository();

      // When
      const codes = [repository.generateExchangeCode(), repository.generateExchangeCode()];

      // Then
      expect(codes[0]).not.toBe(codes[1]);
    });

    it("만료가 기준 시각 전인 state만 limit개씩 지운다", async () => {
      // Given
      const repository = await createRepository();
      const states = [
        { state: "expired-before", expiresAt: AUTH_FIXTURE_NOW.subtract({ milliseconds: 1 }) },
        { state: "expired-earlier", expiresAt: AUTH_FIXTURE_NOW.subtract({ hours: 1 }) },
        { state: "expires-at-cutoff", expiresAt: AUTH_FIXTURE_NOW },
      ];
      for (const { state, expiresAt } of states) {
        await insertState(repository, {
          state,
          provider: "GOOGLE",
          redirectUri: "aido://auth/callback",
          mode: null,
          initiatingUserId: null,
          codeChallenge: null,
          expiresAt,
        });
      }

      // When
      const deletedCounts = [
        await repository.deleteExpiredBefore(AUTH_FIXTURE_NOW, 1),
        await repository.deleteExpiredBefore(AUTH_FIXTURE_NOW, 1),
        await repository.deleteExpiredBefore(AUTH_FIXTURE_NOW, 1),
      ];
      const earlier = AUTH_FIXTURE_NOW.subtract({ hours: 2 });
      const remaining = await Promise.all(
        states.map(async ({ state }) => (await repository.findByState(state, earlier)) != null),
      );

      // Then
      expect(deletedCounts).toEqual([1, 1, 0]);
      expect(remaining).toEqual([false, false, true]);
    });

    it("넣은 state를 같은 객체로 다시 저장하면 또 넣지 않는다", async () => {
      // Given
      const repository = await createRepository();
      stateSequence += 1;
      const created = OAuthState.create({
        id: await repository.nextId(),
        state: `state-${stateSequence}`,
        provider: "GOOGLE",
        redirectUri: "aido://auth/callback",
        mode: null,
        initiatingUserId: null,
        codeChallenge: null,
        now: AUTH_FIXTURE_NOW,
      });
      await repository.save(created);

      // When
      const savedAgain = await repository.save(created);

      // Then
      const stored = await repository.findByState(created.state, AUTH_FIXTURE_NOW);
      expect(savedAgain).toBe(false);
      expect(stored?.toPrimitives()).toEqual(created.toPrimitives());
    });
  });
}
