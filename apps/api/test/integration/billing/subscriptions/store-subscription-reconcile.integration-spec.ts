import { eq, sql } from "drizzle-orm";

import { PremiumAccessReaderPort } from "#api/modules/billing/premium-grants/billing-premium-grants.public";
import { StoreSubscriptionStatusReaderPort } from "#api/modules/billing/subscriptions/application/ports/store-subscription-status.reader.port";
import { SubscriptionEventNotifierPort } from "#api/modules/billing/subscriptions/application/ports/subscription-event-notifier.port";
import { ReconcileStoreSubscriptionsUseCase } from "#api/modules/billing/subscriptions/application/use-cases/reconcile-store-subscriptions.use-case";
import type { RevenueCatWebhookPayload } from "#api/modules/billing/subscriptions/infrastructure/adapters/revenuecat/revenuecat-webhook.wire";
import { StoreSubscriptionReconcileProcessor } from "#api/modules/billing/subscriptions/infrastructure/jobs/store-subscription-reconcile.processor";
import {
  STORE_SUBSCRIPTION_RECONCILE_QUEUE,
  STORE_SUBSCRIPTION_RECONCILE_WINDOW_MS,
} from "#api/modules/billing/subscriptions/infrastructure/jobs/store-subscription-reconcile.queue";
import { RevenueCatWebhookController } from "#api/modules/billing/subscriptions/presentation/http/v1/revenuecat-webhook.controller";
import { subscription, user as userTable } from "#api/platform/database/schema/index";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { StubStoreSubscriptionStatusReader } from "#test/doubles/billing/stub-store-subscription-status.reader";
import type { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { createSubscriptionEventFixture } from "#test/fixtures/billing/subscription-event.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

// 대조는 RevenueCat 읽기 설정이 있을 때만 켜진다. 설정은 앱 모듈을 불러올 때 읽으므로 import보다 먼저 넣고,
// 실제 호출은 Port Stub이 막는다
vi.hoisted(() => {
  process.env.REVENUECAT_API_V2_SECRET_KEY = "sk_integration";
  process.env.REVENUECAT_PROJECT_ID = "proj_integration";
});

const at = new Date("2027-01-04T12:00:10.000Z");
const startedAt = new Date("2026-12-04T12:00:00.000Z");
const expiresAt = new Date("2027-02-04T12:00:00.000Z");
const renewedExpiresAt = new Date("2027-03-04T12:00:00.000Z");
const CHAIN = "reconcile-chain";

const subscriptionEventNotifier: SubscriptionEventNotifierPort = {
  notifySubscriptionEvent: () => {},
  recordBillingIssue: async () => {},
  reportWebhookFailure: () => {},
};

describe("구독 웹훅 뒤 스토어 상태 대조 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let webhook: RevenueCatWebhookController;
  let jobs: InMemoryJobQueue;
  let premiumAccess: PremiumAccessReaderPort;
  const statusReader = new StubStoreSubscriptionStatusReader();

  beforeAll(async () => {
    database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 5 }) });
    client = await database.start();
    context = await createE2eApp({
      testDatabase: database,
      customizeBuilder: (builder) =>
        builder
          .overrideProvider(SubscriptionEventNotifierPort)
          .useValue(subscriptionEventNotifier)
          .overrideProvider(StoreSubscriptionStatusReaderPort)
          .useValue(statusReader),
    });
    webhook = context.module.get(RevenueCatWebhookController);
    jobs = context.module.get(JobQueuePort);
    premiumAccess = context.module.get(PremiumAccessReaderPort);
  });

  beforeEach(async () => {
    await context.reset();
    statusReader.states.clear();
    statusReader.failure = null;
    statusReader.beforeReturn = null;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at);
  });

  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    delete process.env.REVENUECAT_API_V2_SECRET_KEY;
    delete process.env.REVENUECAT_PROJECT_ID;
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database?.stop();
    }
  });

  function storeEvent(
    userId: string,
    payload: RevenueCatWebhookPayload,
    eventId: string,
  ): RevenueCatWebhookPayload {
    return {
      ...payload,
      event: {
        ...payload.event,
        app_user_id: userId,
        original_transaction_id: CHAIN,
        transaction_id: CHAIN,
        id: eventId,
        purchased_at_ms: startedAt.getTime(),
        expiration_at_ms: expiresAt.getTime(),
      },
    };
  }

  async function givenUser(storeAppUserId: string | null = null) {
    const user = createUserRowFixture({
      id: createEntityId(),
      storeAppUserId,
      createdAt: instantFromDate(startedAt),
    });
    await client.insert(userTable).values(user);
    return user;
  }

  async function givenPurchasedChain(overrides: Partial<RevenueCatWebhookPayload["event"]> = {}) {
    const user = await givenUser();
    const purchase = createSubscriptionEventFixture("INITIAL_PURCHASE", overrides);
    await webhook.receive(storeEvent(user.id, purchase, "purchase"));
    return user;
  }

  function transferEvent(ownerId: string, receiverAppUserId: string) {
    return createSubscriptionEventFixture("TRANSFER", {
      transferred_from: [ownerId],
      transferred_to: [receiverAppUserId],
    });
  }

  function pendingReconciliations() {
    return jobs
      .jobsIn(STORE_SUBSCRIPTION_RECONCILE_QUEUE)
      .map(({ payload }) => STORE_SUBSCRIPTION_RECONCILE_QUEUE.payloadSchema.parse(payload));
  }

  function givenStoreAccess(givesAccess: boolean) {
    statusReader.states.set(CHAIN, {
      storeSubscriptionId: CHAIN,
      productId: null,
      periodEndsAt: instantFromDate(expiresAt),
      willRenew: givesAccess,
      isTrial: false,
      givesAccess,
    });
  }

  async function duringRenewal<T>(ownerId: string, run: () => Promise<T>): Promise<T> {
    const { pending } = await client.transaction(async (transaction) => {
      const [writer] = await transaction
        .update(subscription)
        .set({
          userId: ownerId,
          expiresAt: instantFromDate(renewedExpiresAt),
          lastProcessedEventId: "renewal",
        })
        .where(eq(subscription.storeSubscriptionId, CHAIN))
        .returning({ pid: sql<number>`pg_backend_pid()` });
      if (writer == null) {
        throw new Error("갱신할 체인이 없습니다.");
      }
      const pending = Promise.allSettled([run()]);
      await vi.waitFor(
        async () => {
          const waiting = await client.execute<{ blocked: boolean }>(sql`
            SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity
              WHERE datname = current_database() AND ${writer.pid} = ANY(pg_blocking_pids(pid))
            ) AS blocked
          `);
          expect(waiting.rows[0]?.blocked).toBe(true);
        },
        { timeout: 10_000, interval: 20 },
      );
      return { pending };
    });
    const [result] = await pending;
    if (result.status === "rejected") {
      throw result.reason;
    }
    return result.value;
  }

  it("구매 직후 구독을 넘겨받아도 스토어가 회수한 권한은 대조 뒤 사라진다", async () => {
    // Given
    const owner = await givenPurchasedChain();
    const receiver = await givenUser();
    const receiverId = UserId.reconstitute(receiver.id);
    const transfer = transferEvent(owner.id, receiver.id);
    givenStoreAccess(false);

    // When
    await webhook.receive(transfer);
    const beforeReconciliation = await premiumAccess.getPremiumAccess(receiverId);
    const pending = pendingReconciliations();
    vi.setSystemTime(at.getTime() + STORE_SUBSCRIPTION_RECONCILE_WINDOW_MS);
    await jobs.drain(STORE_SUBSCRIPTION_RECONCILE_QUEUE);
    await webhook.receive(transfer);

    // Then
    expect(beforeReconciliation.source).toBe("STORE");
    expect((await premiumAccess.getPremiumAccess(UserId.reconstitute(owner.id))).source).toBeNull();
    expect(pending).toHaveLength(2);
    expect(pending.map(({ data }) => data.userId)).toEqual(
      expect.arrayContaining([owner.id, receiver.id]),
    );
    expect(pendingReconciliations()).toEqual([]);
    expect(
      await client.query.subscription.findFirst({
        columns: { userId: true, status: true },
        where: { storeSubscriptionId: CHAIN },
      }),
    ).toEqual({ userId: receiver.id, status: "EXPIRED" });
    expect((await premiumAccess.getPremiumAccess(receiverId)).source).toBeNull();
  });

  it("이전 소유자가 없어도 같은 분에 별칭과 사용자 ID로 받은 이전은 대조 한 건으로 묶는다", async () => {
    // Given
    const alias = "receiver-alias";
    const receiver = await givenUser(alias);

    // When
    await webhook.receive(transferEvent("deleted-owner-1", alias));
    const afterAlias = pendingReconciliations();
    await webhook.receive(transferEvent("deleted-owner-2", receiver.id));

    // Then
    expect(afterAlias.map(({ data }) => data.userId)).toEqual([receiver.id]);
    expect(pendingReconciliations()).toEqual(afterAlias);
  });

  it("이전 뒤 스토어 조회가 실패하면 권한을 유지하고 같은 작업의 재시도에서 바로잡는다", async () => {
    // Given
    const owner = await givenPurchasedChain();
    await jobs.drain(STORE_SUBSCRIPTION_RECONCILE_QUEUE);
    const receiver = await givenUser();
    const receiverId = UserId.reconstitute(receiver.id);
    givenStoreAccess(false);
    const failure = new Error("store unavailable");
    statusReader.failure = failure;

    // When
    await webhook.receive(transferEvent(owner.id, receiver.id));
    const pending = pendingReconciliations();
    await expect(jobs.drain(STORE_SUBSCRIPTION_RECONCILE_QUEUE)).rejects.toBe(failure);
    const afterFailure = await premiumAccess.getPremiumAccess(receiverId);
    statusReader.failure = null;
    await context.module
      .get(StoreSubscriptionReconcileProcessor)
      .process(pending.map((data) => ({ data, attempt: 2 })));

    // Then
    expect(afterFailure.source).toBe("STORE");
    expect((await premiumAccess.getPremiumAccess(receiverId)).source).toBeNull();
  });

  it("다른 사용자가 갱신 중인 체인을 넘겨받아 해지해도 갱신한 기간까지 이용한다", async () => {
    // Given
    const owner = await givenPurchasedChain();
    const receiver = await givenUser();
    const cancellation = createSubscriptionEventFixture("CANCELLATION", {
      app_user_id: receiver.id,
      original_transaction_id: CHAIN,
      expiration_at_ms: renewedExpiresAt.getTime(),
    });

    // When
    const response = await duringRenewal(owner.id, () => webhook.receive(cancellation));

    // Then
    expect(response).toEqual({ received: true });
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(receiver.id))).toMatchObject({
      source: "STORE",
      periodEndsAt: renewedExpiresAt,
      willRenew: false,
    });
  });

  it("해지 상태가 같아도 체인을 넘겨받은 계정에는 남은 이용 기간을 반영한다", async () => {
    // Given
    const owner = await givenPurchasedChain();
    const receiver = await givenUser();
    const cancellation = createSubscriptionEventFixture("CANCELLATION");
    await webhook.receive(storeEvent(owner.id, cancellation, "cancel-owner"));

    // When
    await webhook.receive(storeEvent(receiver.id, cancellation, "cancel-receiver"));

    // Then
    expect(
      await client.query.user.findFirst({
        columns: { subscriptionStatus: true, subscriptionExpiresAt: true },
        where: { id: receiver.id },
      }),
    ).toEqual({ subscriptionStatus: "ACTIVE", subscriptionExpiresAt: instantFromDate(expiresAt) });
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(receiver.id))).toMatchObject({
      source: "STORE",
      periodEndsAt: expiresAt,
      willRenew: false,
    });
  });

  it("이전 사용자의 만료 응답으로 새 소유자가 갱신한 체인을 끝내지 않는다", async () => {
    // Given
    const owner = await givenPurchasedChain();
    const receiver = await givenUser();
    givenStoreAccess(false);

    // When
    const result = await duringRenewal(receiver.id, () =>
      context.module.get(ReconcileStoreSubscriptionsUseCase).execute({
        userId: owner.id,
        now: instantFromDate(at),
      }),
    );

    // Then
    expect(result).toEqual({ correctedCount: 0, fields: [] });
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(receiver.id))).toMatchObject({
      source: "STORE",
      periodEndsAt: renewedExpiresAt,
      willRenew: true,
    });
  });

  it.each([
    { response: "접근 종료", givesAccess: false, eventId: "renewal" },
    { response: "갱신 전 만료 시각", givesAccess: true, eventId: undefined },
  ])("늦은 $response 응답은 새 갱신을 되돌리지 않는다", async ({ givesAccess, eventId }) => {
    // Given
    const user = await givenPurchasedChain();
    givenStoreAccess(givesAccess);
    statusReader.beforeReturn = async () => {
      await webhook.receive(
        createSubscriptionEventFixture("RENEWAL", {
          app_user_id: user.id,
          original_transaction_id: CHAIN,
          id: eventId,
          expiration_at_ms: renewedExpiresAt.getTime(),
        }),
      );
    };

    // When
    const result = await context.module.get(ReconcileStoreSubscriptionsUseCase).execute({
      userId: user.id,
      now: instantFromDate(at),
    });

    // Then
    expect(result).toEqual({ correctedCount: 0, fields: [] });
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(user.id))).toMatchObject({
      source: "STORE",
      periodEndsAt: renewedExpiresAt,
      willRenew: true,
    });
    expect(
      await client.query.user.findFirst({
        columns: { subscriptionStatus: true, subscriptionExpiresAt: true },
        where: { id: user.id },
      }),
    ).toEqual({
      subscriptionStatus: "ACTIVE",
      subscriptionExpiresAt: instantFromDate(renewedExpiresAt),
    });
  });

  it("대조 중 갱신 안내만 기록한 체인에는 스토어가 알린 만료를 반영한다", async () => {
    // Given
    const owner = await givenPurchasedChain({ product_id: "com.aido.pro.yearly" });
    const noticeAt = instantFromDate(expiresAt).subtract({ hours: 5 * 24 });
    givenStoreAccess(false);
    statusReader.beforeReturn = async () => {
      await client
        .update(subscription)
        .set({
          renewalNoticeExpiresAt: instantFromDate(expiresAt),
          updatedAt: noticeAt,
        })
        .where(eq(subscription.storeSubscriptionId, CHAIN));
    };

    // When
    const result = await context.module.get(ReconcileStoreSubscriptionsUseCase).execute({
      userId: owner.id,
      now: noticeAt,
    });

    // Then
    expect(result.correctedCount).toBe(1);
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(owner.id))).toMatchObject({
      source: null,
      periodEndsAt: null,
    });
  });

  it("같은 1분 안의 웹훅은 대조 잡 하나로 묶이고, 대조가 놓친 갱신·해지 철회를 스토어 상태로 맞춘다", async () => {
    // Given
    const user = await givenPurchasedChain();
    await webhook.receive(
      storeEvent(user.id, createSubscriptionEventFixture("CANCELLATION"), "cancel"),
    );
    statusReader.states.set(CHAIN, {
      storeSubscriptionId: CHAIN,
      productId: "premium_monthly",
      periodEndsAt: Temporal.Instant.fromEpochMilliseconds(renewedExpiresAt.getTime()),
      willRenew: true,
      isTrial: false,
      givesAccess: true,
    });
    const reconcileJobs = [...jobs.jobsIn(STORE_SUBSCRIPTION_RECONCILE_QUEUE)];

    // When
    await jobs.drain(STORE_SUBSCRIPTION_RECONCILE_QUEUE);
    const afterFirstRun = await client.query.subscription.findFirst({
      columns: { status: true, expiresAt: true, updatedAt: true },
      where: { storeSubscriptionId: CHAIN },
    });
    await jobs.enqueue(STORE_SUBSCRIPTION_RECONCILE_QUEUE, {
      name: "reconcile-store-subscriptions",
      data: { userId: user.id },
    });
    await jobs.drain(STORE_SUBSCRIPTION_RECONCILE_QUEUE);

    // Then
    expect(reconcileJobs).toHaveLength(1);
    expect(reconcileJobs[0]?.payload).toEqual({
      name: "reconcile-store-subscriptions",
      data: { userId: user.id },
    });
    expect(afterFirstRun).toMatchObject({
      status: "ACTIVE",
      expiresAt: Temporal.Instant.fromEpochMilliseconds(renewedExpiresAt.getTime()),
    });
    expect(
      await client.query.subscription.findFirst({
        columns: { status: true, expiresAt: true, updatedAt: true },
        where: { storeSubscriptionId: CHAIN },
      }),
    ).toEqual(afterFirstRun);
    expect(await premiumAccess.getPremiumAccess(UserId.reconstitute(user.id))).toMatchObject({
      source: "STORE",
      periodEndsAt: renewedExpiresAt,
      willRenew: true,
    });
  });
});
