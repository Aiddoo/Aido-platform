import { eq, sql } from "drizzle-orm";
import { sortBy } from "es-toolkit";

import { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import { StoreEntitlementReaderPort } from "#api/modules/billing/premium-grants/application/ports/store-entitlement.reader.port";
import { SubscriptionEventNotifierPort } from "#api/modules/billing/subscriptions/application/ports/subscription-event-notifier.port";
import { SubscriptionEventReceiptRepositoryPort } from "#api/modules/billing/subscriptions/application/ports/subscription-event-receipt.repository.port";
import { SubscriptionRepositoryPort } from "#api/modules/billing/subscriptions/application/ports/subscription.repository.port";
import { STORE_RENEWAL_GRACE_MS } from "#api/modules/billing/subscriptions/billing-subscriptions.public";
import { ProviderEventId } from "#api/modules/billing/subscriptions/domain/provider-event-id.vo";
import { StoreSubscriptionId } from "#api/modules/billing/subscriptions/domain/store-subscription-id.vo";
import { SubscriptionEventReceipt } from "#api/modules/billing/subscriptions/domain/subscription-event-receipt.entity";
import { Subscription } from "#api/modules/billing/subscriptions/domain/subscription.aggregate";
import type { RevenueCatWebhookPayload } from "#api/modules/billing/subscriptions/infrastructure/adapters/revenuecat/revenuecat-webhook.wire";
import { RevenueCatWebhookController } from "#api/modules/billing/subscriptions/presentation/http/v1/revenuecat-webhook.controller";
import { UserSubscriptionProjectionPort } from "#api/modules/identity/users/identity-users.public";
import { databaseSqlState } from "#api/platform/database/database-error.util";
import {
  subscription as subscriptionTable,
  subscriptionEventReceipt,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate, toIsoString } from "#api/shared/domain/time/instant";
import { RecordingSubscriptionEventNotifier } from "#test/doubles/billing/recording-subscription-event-notifier";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { createSubscriptionEventFixture } from "#test/fixtures/billing/subscription-event.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const at = new Date("2027-01-04T12:00:00.000Z");
const previousExpiry = new Date("2027-01-03T12:00:00.000Z");
const nextExpiry = new Date("2027-02-03T12:00:00.000Z");
const previousEventAt = at.getTime() - 2000;
const renewedEventAt = at.getTime() - 1000;

const notifier = new RecordingSubscriptionEventNotifier();
const { events, failures, billingIssueUserIds } = notifier;

describe("구독 이벤트 처리 원장과 상태 전이 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let repository: SubscriptionRepositoryPort;
  let projection: UserSubscriptionProjectionPort;
  let entitlementReader: StoreEntitlementReaderPort;
  let useCase: RevenueCatWebhookController;
  let entitlement: EntitlementReaderPort;
  let receipts: SubscriptionEventReceiptRepositoryPort;
  let unitOfWork: UnitOfWorkPort;
  let userId: string;
  const transactionId = "billing-existing-transaction";

  beforeAll(async () => {
    database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 5 }) });
    client = await database.start();
    context = await createE2eApp({
      testDatabase: database,
      customizeBuilder: (builder) =>
        builder.overrideProvider(SubscriptionEventNotifierPort).useValue(notifier),
    });
    repository = context.module.get(SubscriptionRepositoryPort);
    projection = context.module.get(UserSubscriptionProjectionPort);
    entitlementReader = context.module.get(StoreEntitlementReaderPort);
    useCase = context.module.get(RevenueCatWebhookController);
    entitlement = context.module.get(EntitlementReaderPort);
    receipts = context.module.get(SubscriptionEventReceiptRepositoryPort);
    unitOfWork = context.module.get(UnitOfWorkPort);
  });

  beforeEach(async () => {
    await context.reset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at);
    events.length = 0;
    failures.length = 0;
    billingIssueUserIds.length = 0;
    const user = createUserRowFixture({
      id: createEntityId(),
      email: "billing-owner@example.com",
      storeAppUserId: "billing-owner-alias",
      userTag: "BILLBF01",
      subscriptionStatus: "ACTIVE",
      subscriptionExpiresAt: instantFromDate(previousExpiry),
      createdAt: instantFromDate(at),
      updatedAt: instantFromDate(at),
    });
    await client.insert(userTable).values(user);
    userId = user.id;
    await createSubscription({
      userId,
      storeSubscriptionId: StoreSubscriptionId.create(transactionId),
      productId: "premium_monthly",
      status: "ACTIVE",
      startedAt: new Date("2026-12-03T12:00:00.000Z"),
      expiresAt: previousExpiry,
      lastProcessedEventId: "seed-existing-subscription",
    });
  });

  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database?.stop();
    }
  });

  function expiration(eventId: string): RevenueCatWebhookPayload {
    const payload = createSubscriptionEventFixture("EXPIRATION", {
      app_user_id: userId,
      original_transaction_id: transactionId,
      transaction_id: transactionId,
      id: eventId,
      expiration_at_ms: previousExpiry.getTime(),
    });
    payload.event.event_timestamp_ms = previousEventAt;
    return payload;
  }

  function renewal(): RevenueCatWebhookPayload {
    const payload = createSubscriptionEventFixture("RENEWAL", {
      app_user_id: userId,
      original_transaction_id: transactionId,
      transaction_id: transactionId,
      id: "B-new-renewal",
      expiration_at_ms: nextExpiry.getTime(),
    });
    payload.event.event_timestamp_ms = renewedEventAt;
    return payload;
  }

  async function createSubscription(data: {
    userId: string;
    storeSubscriptionId: StoreSubscriptionId;
    productId: string;
    status: "ACTIVE" | "CANCELLED" | "EXPIRED" | "FREE";
    startedAt: Date;
    expiresAt: Date;
    lastProcessedEventId?: string;
  }) {
    await repository.save(
      Subscription.reconstitute({
        id: (await repository.nextId()).value,
        userId: data.userId,
        storeSubscriptionId: data.storeSubscriptionId.value,
        productId: data.productId,
        status: data.status,
        startedAt: instantFromDate(data.startedAt),
        expiresAt: instantFromDate(data.expiresAt),
        gracePeriodEndsAt: null,
        cancelledAt: null,
        lastProcessedEventId: data.lastProcessedEventId ?? null,
        nextProductId: null,
        periodType: null,
        environment: null,
        updatedAt: instantFromDate(at),
      }),
    );
  }

  async function updateUserProjection(
    targetUserId: string,
    data: { subscriptionStatus: "ACTIVE" | "CANCELLED" | "FREE"; subscriptionExpiresAt?: Date },
  ) {
    await projection.update(UserId.reconstitute(targetUserId), {
      subscriptionStatus: data.subscriptionStatus,
      ...(data.subscriptionExpiresAt != null && {
        subscriptionExpiresAt: instantFromDate(data.subscriptionExpiresAt),
      }),
    });
  }

  async function snapshot() {
    const subscription = await repository.findByStoreSubscriptionId(
      StoreSubscriptionId.create(transactionId),
    );
    const user = await client.query.user.findFirst({ where: { id: userId } });
    return {
      subscriptionStatus: subscription?.status,
      lastProcessedEventId: subscription?.toPrimitives().lastProcessedEventId,
      storedSubscriptionExpiry:
        subscription == null ? undefined : toIsoString(subscription.expiresAt),
      userStatus: user?.subscriptionStatus,
      userExpiry:
        user?.subscriptionExpiresAt == null ? null : toIsoString(user.subscriptionExpiresAt),
      premiumAccess: await entitlement.can(UserId.reconstitute(userId), "AI_REPORT"),
    };
  }

  it("SANDBOX 구매도 프리미엄을 주고 구독 행·처리 원장에 결제 환경을 남긴다", async () => {
    // Given
    const sandboxTransactionId = "billing-sandbox-transaction";
    const body = createSubscriptionEventFixture("INITIAL_PURCHASE", {
      app_user_id: userId,
      original_transaction_id: sandboxTransactionId,
      transaction_id: sandboxTransactionId,
      id: "sandbox-purchase",
      purchased_at_ms: at.getTime(),
      expiration_at_ms: nextExpiry.getTime(),
      environment: "SANDBOX",
    });

    // When
    await useCase.receive(body);

    // Then
    const stored = await client.query.subscription.findFirst({
      columns: { environment: true },
      where: { storeSubscriptionId: sandboxTransactionId },
    });
    const receipt = await client.query.subscriptionEventReceipt.findFirst({
      columns: { environment: true },
      where: { eventId: "sandbox-purchase" },
    });
    expect(stored?.environment).toBe("SANDBOX");
    expect(receipt?.environment).toBe("SANDBOX");
    expect(events.at(-1)?.environment).toBe("SANDBOX");
    expect(await entitlement.canInTransaction(UserId.reconstitute(userId), "AI_REPORT")).toBe(true);
  });

  it("A 만료→B 갱신→동일 A 재전송은 최신 프리미엄 권한을 유지해야 한다", async () => {
    // Given
    const oldEvent = expiration("A-previous-expiration");
    await useCase.receive(oldEvent);
    await useCase.receive(renewal());
    const beforeReplay = await snapshot();
    expect(beforeReplay.premiumAccess).toBe(true);
    expect(beforeReplay.userStatus).toBe("ACTIVE");

    // When
    const response = await useCase.receive(oldEvent);
    const afterReplay = await snapshot();

    // Then
    expect(failures).toEqual([]);
    expect(response).toEqual({ received: true });
    expect(afterReplay.userStatus).toBe("ACTIVE");
    expect(afterReplay.premiumAccess).toBe(true);
    expect(afterReplay.lastProcessedEventId).toBe("B-new-renewal");
    expect(events).toHaveLength(2);
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(2);
  });

  it("최신 갱신 뒤 도착한 별도 id의 과거 만료는 최신 프리미엄 권한을 유지해야 한다", async () => {
    // Given
    await useCase.receive(renewal());
    const beforeDelayedEvent = await snapshot();
    expect(beforeDelayedEvent.premiumAccess).toBe(true);
    expect(beforeDelayedEvent.userStatus).toBe("ACTIVE");

    // When
    const response = await useCase.receive(expiration("C-delayed-previous-expiration"));
    const afterDelayedEvent = await snapshot();

    // Then
    expect(failures).toEqual([]);
    expect(response).toEqual({ received: true });
    expect(afterDelayedEvent.userStatus).toBe("ACTIVE");
    expect(afterDelayedEvent.premiumAccess).toBe(true);
    expect(afterDelayedEvent.lastProcessedEventId).toBe("B-new-renewal");
    expect(events).toHaveLength(1);
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(2);
  });

  it.each([
    { type: "CANCELLATION", extra: {} },
    { type: "UNCANCELLATION", extra: {} },
    { type: "EXPIRATION", extra: {} },
    { type: "PRODUCT_CHANGE", extra: { new_product_id: "premium_yearly" } },
    {
      type: "SUBSCRIPTION_EXTENDED",
      extra: { expiration_at_ms: new Date("2027-02-10T12:00:00.000Z").getTime() },
    },
  ])("같은 $type 전이를 다른 ID로 받으면 원장에만 남긴다", async ({ type, extra }) => {
    // Given
    await useCase.receive(renewal());
    const period = {
      app_user_id: userId,
      original_transaction_id: transactionId,
      expiration_at_ms: nextExpiry.getTime(),
    };
    if (type === "UNCANCELLATION") {
      await useCase.receive(createSubscriptionEventFixture("CANCELLATION", period));
    }
    const first = createSubscriptionEventFixture(type, { ...period, ...extra, id: "first" });
    await useCase.receive(first);
    const beforeReplay = await snapshot();
    const notified = events.map((event) => event.eventId);

    // When
    const response = await useCase.receive({
      ...first,
      event: { ...first.event, id: "same-change" },
    });

    // Then
    expect(response).toEqual({ received: true });
    expect(failures).toEqual([]);
    expect(beforeReplay.lastProcessedEventId).toBe("first");
    expect(await snapshot()).toEqual(beforeReplay);
    expect(notified.at(-1)).toBe("first");
    expect(events.map((event) => event.eventId)).toEqual(notified);
    expect(
      await client.query.subscriptionEventReceipt.findFirst({
        columns: { eventType: true },
        where: { eventId: "same-change" },
      }),
    ).toEqual({ eventType: type });
  });

  it("지난 기간의 결제 문제는 갱신을 되돌리지 않고 재전송돼도 한 번만 알린다", async () => {
    // Given
    await useCase.receive(renewal());
    const issue = createSubscriptionEventFixture("BILLING_ISSUE", {
      app_user_id: userId,
      original_transaction_id: transactionId,
      id: "previous-billing-issue",
      expiration_at_ms: previousExpiry.getTime(),
      grace_period_expiration_at_ms: new Date("2027-01-19T12:00:00.000Z").getTime(),
    });

    // When
    await useCase.receive(issue);
    await useCase.receive(issue);

    // Then
    expect(failures).toEqual([]);
    expect(events.map((event) => event.kind)).toEqual(["RENEWED", "BILLING_ISSUE"]);
    expect(billingIssueUserIds).toEqual([userId]);
    expect(
      await client.query.subscription.findFirst({
        columns: { lastProcessedEventId: true, gracePeriodEndsAt: true, expiresAt: true },
        where: { storeSubscriptionId: transactionId },
      }),
    ).toEqual({
      lastProcessedEventId: "B-new-renewal",
      gracePeriodEndsAt: null,
      expiresAt: instantFromDate(nextExpiry),
    });
  });

  function initialPurchase(appUserId = userId) {
    return createSubscriptionEventFixture("INITIAL_PURCHASE", {
      app_user_id: appUserId,
      original_transaction_id: "new-subscription-chain",
      transaction_id: "new-subscription-chain",
      id: "initial-purchase-event",
      purchased_at_ms: at.getTime(),
      expiration_at_ms: nextExpiry.getTime(),
    });
  }

  async function holdUserLock() {
    const released = Promise.withResolvers<void>();
    const acquired = Promise.withResolvers<void>();
    const holding = client.transaction(async (transaction) => {
      await transaction
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .for("no key update");
      acquired.resolve();
      await released.promise;
    });
    await Promise.race([
      acquired.promise,
      holding.then(() => {
        throw new Error("경쟁 요청 전에 사용자 잠금이 해제되었습니다.");
      }),
    ]);
    return {
      async release() {
        released.resolve();
        await holding;
      },
    };
  }

  it("사용자 id와 RevenueCat alias로 같은 이벤트가 동시에 도착해도 한 번만 반영한다", async () => {
    // Given
    const lock = await holdUserLock();
    const responses = Promise.allSettled([
      useCase.receive(initialPurchase()),
      useCase.receive(initialPurchase("billing-owner-alias")),
    ]);

    // When
    try {
      await vi.waitFor(
        async () => {
          const waiting = await client.execute<{ count: number }>(sql`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query ILIKE '%User%FOR NO KEY UPDATE%'
          `);
          expect(waiting.rows[0]?.count).toBe(2);
        },
        { timeout: 10_000 },
      );
    } finally {
      await lock.release();
      await responses;
    }

    // Then
    expect((await responses).map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(failures).toEqual([]);
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("new-subscription-chain"),
      ),
    ).toSatisfy(
      (subscription: Subscription | null) =>
        subscription?.status === "ACTIVE" &&
        subscription.toPrimitives().lastProcessedEventId === "initial-purchase-event" &&
        subscription.expiresAt.epochMilliseconds === nextExpiry.getTime(),
    );
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(await entitlement.can(UserId.reconstitute(userId), "AI_REPORT")).toBe(true);
  });

  it("구독 INSERT의 실제 FK 오류는 처리 원장도 rollback하고 던져, 다시 보낸 같은 이벤트를 처리할 수 있다", async () => {
    // Given
    const saveSubscription = repository.save.bind(repository);
    const failure = vi
      .spyOn(repository, "save")
      .mockImplementationOnce((aggregate) =>
        saveSubscription(
          Subscription.reconstitute({ ...aggregate.toPrimitives(), userId: createEntityId() }),
        ),
      );

    // When
    const firstAttempt = await useCase
      .receive(initialPurchase())
      .catch((error: unknown) => error)
      .finally(() => failure.mockRestore());

    // Then
    expect(databaseSqlState(firstAttempt)).toBe("23503");
    expect(failures).toEqual([]);
    expect(await client.select().from(subscriptionEventReceipt)).toEqual([]);
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("new-subscription-chain"),
      ),
    ).toBeNull();
    expect((await snapshot()).userExpiry).toBe(previousExpiry.toISOString());
    expect(events).toEqual([]);
    await expect(useCase.receive(initialPurchase())).resolves.toEqual({ received: true });
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("new-subscription-chain"),
      ),
    ).toMatchObject({
      status: "ACTIVE",
    });
    expect(events).toHaveLength(1);
  });

  it("사용자 projection 갱신 실패는 먼저 생성한 구독과 처리 원장도 rollback하고 던진다", async () => {
    // Given
    const updateUser = projection.update.bind(projection);
    const failure = vi
      .spyOn(projection, "update")
      .mockImplementationOnce((_userId, data) =>
        updateUser(UserId.reconstitute(createEntityId()), data),
      );

    // When
    const firstAttempt = useCase.receive(initialPurchase()).finally(() => failure.mockRestore());

    // Then
    await expect(firstAttempt).rejects.toBeInstanceOf(Error);
    expect(failures).toEqual([]);
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("new-subscription-chain"),
      ),
    ).toBeNull();
    expect(await client.select().from(subscriptionEventReceipt)).toEqual([]);
    expect((await snapshot()).userExpiry).toBe(previousExpiry.toISOString());
    expect(events).toEqual([]);
    await useCase.receive(initialPurchase());
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("new-subscription-chain"),
      ),
    ).toMatchObject({
      status: "ACTIVE",
    });
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it("같은 트랜잭션에서 중복 claim을 건너뛰어도 뒤의 사용자 변경을 커밋한다", async () => {
    // Given
    const input = SubscriptionEventReceipt.create({
      provider: "REVENUECAT",
      eventId: ProviderEventId.reconstitute("duplicate-in-same-transaction"),
      eventType: "RENEWAL",
      environment: null,
      now: instantFromDate(at),
    });

    // When
    await unitOfWork.run(async () => {
      expect(await receipts.claim(input)).toBe(true);
      expect(await receipts.claim(input)).toBe(false);
      await updateUserProjection(userId, { subscriptionStatus: "CANCELLED" });
    });

    // Then
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
    expect((await snapshot()).userStatus).toBe("CANCELLED");
  });

  it("배포 이전 마지막 이벤트 id의 재전송은 원장에 흡수하고 부수 효과를 반복하지 않는다", async () => {
    // Given
    const payload = renewal();
    payload.event.id = "seed-existing-subscription";

    // When
    await useCase.receive(payload);

    // Then
    expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
    expect((await snapshot()).lastProcessedEventId).toBe("seed-existing-subscription");
    expect((await snapshot()).userExpiry).toBe(previousExpiry.toISOString());
    expect(events).toEqual([]);
    expect(failures).toEqual([]);
  });

  it.each(["same-period", "missing-period"])(
    "id와 생성 시각이 없는 legacy 만료 %s는 기존 동작을 유지한다",
    async (period) => {
      // Given
      await useCase.receive(renewal());
      const payload = expiration("unused-id");
      payload.event.id = undefined;
      payload.event.event_timestamp_ms = undefined;
      payload.event.expiration_at_ms = period === "same-period" ? nextExpiry.getTime() : undefined;

      // When
      await useCase.receive(payload);

      // Then
      expect(await snapshot()).toMatchObject({
        subscriptionStatus: "EXPIRED",
        userStatus: "FREE",
        userExpiry: null,
        premiumAccess: false,
        lastProcessedEventId: "B-new-renewal",
      });
      expect(events).toHaveLength(2);
      expect(await client.select().from(subscriptionEventReceipt)).toHaveLength(1);
      expect(failures).toEqual([]);
    },
  );
  async function givenOtherSubscription(
    overrides: Partial<Parameters<typeof createSubscription>[0]> = {},
  ) {
    await createSubscription({
      userId,
      storeSubscriptionId: StoreSubscriptionId.create("other-subscription-chain"),
      productId: "premium_monthly",
      status: "ACTIVE",
      startedAt: at,
      expiresAt: nextExpiry,
      ...overrides,
    });
  }

  async function givenActiveUserProjection() {
    await updateUserProjection(userId, {
      subscriptionStatus: "ACTIVE",
      subscriptionExpiresAt: nextExpiry,
    });
  }

  it.each([
    { name: "만료", type: "EXPIRATION", cancelReason: undefined },
    { name: "환불", type: "CANCELLATION", cancelReason: "CUSTOMER_SUPPORT" },
  ])(
    "과거 체인의 $name 이벤트는 다른 최신 활성 체인의 권한을 보존한다",
    async ({ type, cancelReason }) => {
      // Given
      await givenActiveUserProjection();
      await givenOtherSubscription();
      expect(await entitlement.can(UserId.reconstitute(userId), "AI_REPORT")).toBe(true);
      const body = createSubscriptionEventFixture(type, {
        ...(cancelReason === undefined ? {} : { cancel_reason: cancelReason }),
        app_user_id: userId,
        original_transaction_id: transactionId,
        transaction_id: transactionId,
        id: "old-chain-negative-event",
        expiration_at_ms: previousExpiry.getTime(),
      });

      // When
      await useCase.receive(body);

      // Then
      expect(
        await repository.findByStoreSubscriptionId(StoreSubscriptionId.create(transactionId)),
      ).toMatchObject({ status: "EXPIRED" });
      expect(
        await repository.findByStoreSubscriptionId(
          StoreSubscriptionId.create("other-subscription-chain"),
        ),
      ).toSatisfy(
        (subscription: Subscription | null) =>
          subscription?.status === "ACTIVE" &&
          subscription.expiresAt.epochMilliseconds === nextExpiry.getTime(),
      );
      expect(await snapshot()).toMatchObject({
        userStatus: "ACTIVE",
        userExpiry: nextExpiry.toISOString(),
        premiumAccess: true,
      });
      expect(events).toHaveLength(1);
      expect(failures).toEqual([]);
    },
  );

  it("다른 활성 체인의 만료일이 더 짧으면 사용자 권한도 그 기간으로 제한한다", async () => {
    // Given
    const shorterExpiry = new Date("2027-01-05T12:00:00.000Z");
    await givenActiveUserProjection();
    await givenOtherSubscription({ expiresAt: shorterExpiry });

    // When
    await useCase.receive(expiration("shorter-other-chain-expiration"));

    // Then
    expect(await snapshot()).toMatchObject({
      userStatus: "ACTIVE",
      userExpiry: shorterExpiry.toISOString(),
      premiumAccess: true,
    });
    expect(failures).toEqual([]);
  });

  it("취소됐지만 미래까지 유효한 다른 체인도 기존 활성 권한을 보존한다", async () => {
    // Given
    await givenActiveUserProjection();
    await givenOtherSubscription({ status: "CANCELLED" });

    // When
    await useCase.receive(expiration("other-cancelled-chain-expiration"));

    // Then
    expect(await snapshot()).toMatchObject({
      userStatus: "ACTIVE",
      userExpiry: nextExpiry.toISOString(),
      premiumAccess: true,
    });
    expect(
      await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create("other-subscription-chain"),
      ),
    ).toMatchObject({
      status: "CANCELLED",
    });
    expect(failures).toEqual([]);
  });

  it("권한 조회는 대상 체인·환불/무료·만료 경계·다른 사용자의 구독을 제외한다", async () => {
    // Given
    await givenActiveUserProjection();
    const distantExpiry = new Date("2028-01-04T12:00:00.000Z");
    await client
      .update(subscriptionTable)
      .set({ expiresAt: instantFromDate(distantExpiry) })
      .where(eq(subscriptionTable.storeSubscriptionId, transactionId));
    await givenOtherSubscription({
      storeSubscriptionId: StoreSubscriptionId.create("refunded-other"),
      status: "EXPIRED",
      expiresAt: distantExpiry,
    });
    await givenOtherSubscription({
      storeSubscriptionId: StoreSubscriptionId.create("free-other"),
      status: "FREE",
      expiresAt: distantExpiry,
    });
    await givenOtherSubscription({
      storeSubscriptionId: StoreSubscriptionId.create("expired-boundary-other"),
      status: "ACTIVE",
      expiresAt: new Date(at.getTime() - STORE_RENEWAL_GRACE_MS),
    });
    const foreignUser = createUserRowFixture({
      id: createEntityId(),
      email: "foreign-billing@example.com",
      userTag: "BILLF001",
    });
    await client.insert(userTable).values(foreignUser);
    await givenOtherSubscription({
      storeSubscriptionId: StoreSubscriptionId.create("foreign-other"),
      userId: foreignUser.id,
      expiresAt: distantExpiry,
    });
    const body = expiration("exclude-ineligible-chains");
    body.event.expiration_at_ms = distantExpiry.getTime();

    // When
    await useCase.receive(body);

    // Then
    expect(await snapshot()).toMatchObject({
      userStatus: "FREE",
      userExpiry: null,
      premiumAccess: false,
    });
    expect(failures).toEqual([]);
  });

  it("스토어 엔타이틀먼트 조회는 한 사용자의 체인 전체를 한 번에 읽는다", async () => {
    // Given
    const shorterExpiry = new Date("2027-01-05T12:00:00.000Z");
    await givenOtherSubscription({
      storeSubscriptionId: StoreSubscriptionId.create("shorter-other"),
      expiresAt: shorterExpiry,
    });
    await givenOtherSubscription({ status: "CANCELLED", expiresAt: nextExpiry });

    // When
    const entitlements = (await entitlementReader.listByUserId(UserId.reconstitute(userId))).map(
      (entitlement) => ({
        ...entitlement,
        startedAt: toIsoString(entitlement.startedAt),
        expiresAt: toIsoString(entitlement.expiresAt),
      }),
    );

    // Then
    expect(sortBy(entitlements, [(entitlement) => entitlement.storeSubscriptionId])).toEqual([
      {
        storeSubscriptionId: transactionId,
        productId: "premium_monthly",
        startedAt: "2026-12-03T12:00:00.000Z",
        status: "ACTIVE",
        expiresAt: toIsoString(instantFromDate(previousExpiry)),
        gracePeriodEndsAt: null,
        periodType: null,
      },
      {
        storeSubscriptionId: "other-subscription-chain",
        productId: "premium_monthly",
        startedAt: "2027-01-04T12:00:00.000Z",
        status: "CANCELLED",
        expiresAt: toIsoString(instantFromDate(nextExpiry)),
        gracePeriodEndsAt: null,
        periodType: null,
      },
      {
        storeSubscriptionId: "shorter-other",
        productId: "premium_monthly",
        startedAt: "2027-01-04T12:00:00.000Z",
        status: "ACTIVE",
        expiresAt: toIsoString(instantFromDate(shorterExpiry)),
        gracePeriodEndsAt: null,
        periodType: null,
      },
    ]);
  });

  it.each(["FREE", "CANCELLED"] as const)(
    "기존 %s 사용자의 다른 활성 체인이 다른 사용자에게 옮겨 갔으면 권한을 되살리지 않는다",
    async (subscriptionStatus) => {
      // Given
      await updateUserProjection(userId, { subscriptionStatus, subscriptionExpiresAt: nextExpiry });
      await givenOtherSubscription();
      const receiver = createUserRowFixture({
        id: createEntityId(),
        email: `transfer-receiver-${subscriptionStatus.toLowerCase()}@example.com`,
        userTag: `BILLT${subscriptionStatus.slice(0, 3)}`,
      });
      await client.insert(userTable).values(receiver);
      await repository.takeOverChains(
        [UserId.reconstitute(userId)],
        UserId.reconstitute(receiver.id),
        instantFromDate(at),
      );
      const chain = await repository.findByStoreSubscriptionId(
        StoreSubscriptionId.create(transactionId),
      );
      if (chain?.transferTo(UserId.reconstitute(userId), instantFromDate(at)) === true) {
        await repository.save(chain);
      }

      // When
      await useCase.receive(expiration("no-automatic-reactivation"));

      // Then
      expect(await snapshot()).toMatchObject({
        userStatus: "FREE",
        userExpiry: null,
        premiumAccess: false,
      });
      expect(failures).toEqual([]);
    },
  );
});
