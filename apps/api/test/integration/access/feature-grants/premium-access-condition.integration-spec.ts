import { GetResolvedAccessUseCase } from "#api/modules/access/feature-grants/application/use-cases/get-resolved-access.use-case";
import { EntitlementReaderAdapter } from "#api/modules/access/feature-grants/infrastructure/adapters/entitlement-reader.adapter";
import { DrizzleAccessStateReader } from "#api/modules/access/feature-grants/infrastructure/persistence/drizzle-access-state.reader";
import {
  activeSubscriptionCondition,
  flagAccessCondition,
} from "#api/modules/access/feature-grants/infrastructure/persistence/premium-access-conditions.query-fragment";
import { isExemptFromDormancy } from "#api/modules/access/shared/domain/entitlement.domain-service";
import { hasPaidAccess } from "#api/modules/access/shared/domain/paid-access.domain-service";
import { STORE_RENEWAL_GRACE_MS } from "#api/modules/billing/subscriptions/billing-subscriptions.public";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import {
  featureGrant,
  subscription,
  user,
  userPreference,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { DateClock } from "#test/doubles/platform/date-clock";
import { createUserPreferenceRowFixture } from "#test/fixtures/identity/user-preference-row.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createSchedulerReaders } from "#test/integration/helpers/scheduler-readers";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { suppressLogger } from "#test/setup/suppress-logger";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const TODAY = Temporal.PlainDate.from("2026-11-03");
const TOMORROW = Temporal.PlainDate.from("2026-11-04");

type Scenario =
  | "expiredProjection"
  | "renewingInGrace"
  | "renewingAfterGrace"
  | "cancelledStoreExpired"
  | "cancelledInBillingGrace"
  | "billingGraceEnded"
  | "noDeadline"
  | "futureProjection"
  | "admin"
  | "free";

describe("유효 프리미엄 SQL 조건과 스케줄러 대상 (실제 PostgreSQL)", () => {
  const statements: string[] = [];
  const database = new TestDatabase({
    createClient: (url) =>
      createTestClient(url, { max: 2 }, (statement) => statements.push(statement)),
  });
  let client: TestDatabaseClient;
  let memory: InMemoryCacheStore;
  let reader: ReturnType<typeof createSchedulerReaders>;
  let entitlement: EntitlementReaderAdapter;
  let entitlementReader: DrizzleAccessStateReader;
  let userIds: Record<Scenario, string>;

  beforeAll(async () => {
    client = await database.start();
    memory = new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 });
    const { transactionHost } = createDatabaseTransactionFixture(client);
    reader = createSchedulerReaders({
      transactionHost: transactionHost,
      cache: memory,
      clock: new DateClock(),
    });
    entitlementReader = new DrizzleAccessStateReader(transactionHost);
    entitlement = new EntitlementReaderAdapter(
      new GetResolvedAccessUseCase({
        accessStateReader: entitlementReader,
        entitlementCache: { wrap: (_userId, factory) => factory() },
        clock: new DateClock(),
      }),
    );
  });

  beforeEach(async () => {
    suppressLogger();
    await database.cleanup();
    const now = Date.now();
    const at = (offsetMs: number) => new Date(now + offsetMs);
    userIds = {
      expiredProjection: createEntityId(),
      renewingInGrace: createEntityId(),
      renewingAfterGrace: createEntityId(),
      cancelledStoreExpired: createEntityId(),
      cancelledInBillingGrace: createEntityId(),
      billingGraceEnded: createEntityId(),
      noDeadline: createEntityId(),
      futureProjection: createEntityId(),
      admin: createEntityId(),
      free: createEntityId(),
    };
    const active = (id: string, subscriptionExpiresAt: Date | null) =>
      createUserRowFixture({
        id,
        subscriptionStatus: "ACTIVE",
        subscriptionExpiresAt:
          subscriptionExpiresAt == null ? null : instantFromDate(subscriptionExpiresAt),
      });
    await client
      .insert(user)
      .values([
        active(userIds.expiredProjection, at(-4 * HOUR_MS)),
        active(userIds.renewingInGrace, at(-HOUR_MS)),
        active(userIds.renewingAfterGrace, at(-STORE_RENEWAL_GRACE_MS - HOUR_MS)),
        active(userIds.cancelledStoreExpired, at(-HOUR_MS)),
        active(userIds.cancelledInBillingGrace, at(-5 * DAY_MS)),
        active(userIds.billingGraceEnded, at(-20 * DAY_MS)),
        active(userIds.noDeadline, null),
        active(userIds.futureProjection, at(24 * HOUR_MS)),
        createUserRowFixture({ id: userIds.admin, role: "ADMIN" }),
        createUserRowFixture({ id: userIds.free }),
      ]);
    const store = (
      userId: string,
      status: "ACTIVE" | "CANCELLED",
      expiresAt: Date,
      gracePeriodEndsAt: Date | null = null,
    ) => ({
      userId,
      storeSubscriptionId: `store-${userId}`,
      productId: "premium_monthly",
      status,
      startedAt: instantFromDate(at(-30 * 24 * HOUR_MS)),
      expiresAt: instantFromDate(expiresAt),
      gracePeriodEndsAt: gracePeriodEndsAt == null ? null : instantFromDate(gracePeriodEndsAt),
      updatedAt: instantFromDate(at(0)),
    });
    await client.insert(subscription).values([
      store(userIds.renewingInGrace, "ACTIVE", at(-HOUR_MS)),
      {
        ...store(userIds.renewingInGrace, "CANCELLED", at(-2 * DAY_MS)),
        storeSubscriptionId: "prior-store",
      },
      store(userIds.renewingAfterGrace, "ACTIVE", at(-STORE_RENEWAL_GRACE_MS - HOUR_MS)),
      store(userIds.cancelledStoreExpired, "CANCELLED", at(-HOUR_MS)),
      // 결제 실패(BILLING_ISSUE + CANCELLATION) 뒤 스토어 결제 유예 10일째
      store(userIds.cancelledInBillingGrace, "CANCELLED", at(-5 * DAY_MS), at(5 * DAY_MS)),
      store(userIds.billingGraceEnded, "ACTIVE", at(-20 * DAY_MS), at(-HOUR_MS)),
    ]);
    await client
      .insert(userPreference)
      .values(Object.values(userIds).map((id) => createUserPreferenceRowFixture({ userId: id })));
  });

  afterAll(async () => {
    await database.stop();
  });

  const premium: Scenario[] = [
    "renewingInGrace",
    "cancelledInBillingGrace",
    "noDeadline",
    "futureProjection",
    "admin",
  ];
  const free: Scenario[] = [
    "expiredProjection",
    "renewingAfterGrace",
    "cancelledStoreExpired",
    "billingGraceEnded",
    "free",
  ];

  it("스토어 구독이 두 건이어도 지급 수량은 한 번만 합산하고 권한을 한 SQL로 읽는다", async () => {
    // Given
    const userId = userIds.renewingInGrace;
    await client.insert(featureGrant).values([
      { userId, resource: "FRIEND", quantity: 1, sourceKey: "invite:1" },
      { userId, resource: "FRIEND", quantity: 2, sourceKey: "invite:2" },
    ]);
    statements.length = 0;

    // When
    const { state, grants } = await entitlementReader.readSnapshot(UserId.reconstitute(userId), {
      activeOnly: true,
    });

    // Then
    expect(statements).toHaveLength(1);
    expect(state?.subscriptionStatus).toBe("ACTIVE");
    expect(grants).toEqual({ FRIEND: 3 });
  });

  it("만료가 지난 ACTIVE projection은 무료 대상이고 자동 갱신 유예 안의 구독자는 프리미엄 대상이다", async () => {
    // When
    const freeRecipients = await reader.weeklyAchievementStats.listFreeRecipients(
      Object.values(userIds).map((userId) => UserId.reconstitute(userId)),
    );
    const premiumMorning = await reader.scheduledReminder.listPremiumMorningReminderUsers(
      {
        timezones: ["UTC"],
        times: [{ hour: 8, minute: 0 }],
        today: TODAY,
        tomorrow: TOMORROW,
        localTime: "08:00",
        lastUse: {
          since: Temporal.Instant.from("2000-01-01T00:00:00Z"),
          until: Temporal.Instant.from("2100-01-01T00:00:00Z"),
        },
      },
      { afterUserId: null, limit: 100 },
    );

    // Then
    expect(freeRecipients.map(({ userId }) => userId).sort()).toEqual(
      free.map((scenario) => userIds[scenario]).sort(),
    );
    expect(premiumMorning.map((row) => row.id).sort()).toEqual(
      premium.map((scenario) => userIds[scenario]).sort(),
    );
  });

  it("여러 소유자의 휴면 예외를 한 SQL로 읽고 유예·관리자도 개별 권한과 같게 판단한다", async () => {
    // Given
    const owners = Object.values(userIds).map((id) => UserId.reconstitute(id));
    const decisions = await Promise.all(
      owners.map(async (owner) => ({
        id: owner.value,
        exempt: isExemptFromDormancy((await entitlement.getEntitlements(owner)).plan),
      })),
    );
    statements.length = 0;

    // When
    const exempt = await entitlementReader.listDormancyExemptUserIds(owners, new DateClock().now());

    // Then
    expect(statements).toHaveLength(1);
    expect(exempt).toEqual(new Set(decisions.filter((row) => row.exempt).map((row) => row.id)));
  });

  it("관리자와 스토어 유예를 포함해 일괄 선정과 계정별 요금제·AI 기능 판정이 일치한다", async () => {
    // Given
    const at = new Date();
    const owners = Object.values(userIds).map((id) => UserId.reconstitute(id));
    const decisions = await Promise.all(
      owners.map(async (owner) => ({
        id: owner.value,
        plan: (await entitlement.getEntitlements(owner)).plan,
        report: await entitlement.canInTransaction(owner, "AI_REPORT"),
        suggestion: await entitlement.canInTransaction(owner, "AI_SUGGESTION"),
      })),
    );

    // When
    const freeRecipients = await reader.weeklyAchievementStats.listFreeRecipients(owners);
    const freeIds = new Set(freeRecipients.map(({ userId }) => userId));
    const flags = await client
      .select({
        id: user.id,
        report: flagAccessCondition(user, "AI_REPORT", at),
        suggestion: flagAccessCondition(user, "AI_SUGGESTION", at),
      })
      .from(user);
    const byId = new Map(flags.map((row) => [row.id, row]));

    // Then
    for (const { id, plan, report, suggestion } of decisions) {
      expect(freeIds.has(id), id).toBe(plan === "free");
      expect(byId.get(id), id).toEqual({ id, report, suggestion });
    }
  });

  it("유료 접근은 TS hasPaidAccess·/me isPremium·SQL activeSubscriptionCondition이 모두 같다", async () => {
    // Given
    const at = new Date();
    const sqlRows = await client
      .select({ id: user.id, paid: activeSubscriptionCondition(user, at) })
      .from(user);
    const sqlPaid = new Map(sqlRows.map((row) => [row.id, row.paid === true]));

    // When
    const decisions = await Promise.all(
      Object.entries(userIds).map(async ([scenario, id]) => {
        const { state } = await entitlementReader.readSnapshot(UserId.reconstitute(id), {
          activeOnly: true,
        });
        return {
          scenario,
          sql: sqlPaid.get(id),
          ts: state != null && hasPaidAccess({ state, now: instantFromDate(at) }),
          isPremium: (await entitlement.getEntitlements(UserId.reconstitute(id))).isPremium,
        };
      }),
    );

    // Then
    for (const decision of decisions) {
      expect([decision.ts, decision.isPremium], decision.scenario).toEqual([
        decision.sql,
        decision.sql,
      ]);
    }
  });
});
