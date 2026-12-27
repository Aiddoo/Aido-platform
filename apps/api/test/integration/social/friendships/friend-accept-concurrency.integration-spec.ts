import { ErrorCode } from "@aido/api/errors";
import { eq, sql } from "drizzle-orm";

import { DrizzleUserBriefReader } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user-brief.reader";
import type { FriendshipCachePort } from "#api/modules/social/friendships/application/ports/friendship-cache.port";
import type { FriendshipNotifierPort } from "#api/modules/social/friendships/application/ports/friendship-notifier.port";
import { AcceptFriendRequestUseCase } from "#api/modules/social/friendships/application/use-cases/accept-friend-request.use-case";
import { NotifyFirstFriendMilestoneUseCase } from "#api/modules/social/friendships/application/use-cases/notify-first-friend-milestone.use-case";
import { FriendProfileReaderAdapter } from "#api/modules/social/friendships/infrastructure/adapters/friend-profile-reader.adapter";
import { DrizzleFriendReader } from "#api/modules/social/friendships/infrastructure/persistence/drizzle-friend.reader";
import { DrizzleFriendshipRepository } from "#api/modules/social/friendships/infrastructure/persistence/drizzle-friendship.repository";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import { friendship as friendshipTable, user } from "#api/platform/database/schema/index";
import { DateClock } from "#test/doubles/platform/date-clock";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createFriendshipRowFixture } from "#test/fixtures/social/social-row.fixture";
import { createTestClient, createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const ACCEPTANCE_TIME = new Date("2027-01-08T12:00:00Z");

describe("친구 수락 경쟁 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let receiverId: string;
  let firstSenderId: string;
  let secondSenderId: string;
  let requestId: string;
  let acceptFriendRequest: AcceptFriendRequestUseCase;
  let mutualNotifications: number;
  let milestoneNotifications: number;

  beforeAll(async () => {
    database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 6 }) });
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(ACCEPTANCE_TIME);
    mutualNotifications = 0;
    milestoneNotifications = 0;
    const receiver = createUserRowFixture();
    const firstSender = createUserRowFixture();
    const secondSender = createUserRowFixture();
    const users = [receiver, firstSender, secondSender];
    await client.insert(user).values(users);
    receiverId = receiver.id;
    firstSenderId = firstSender.id;
    secondSenderId = secondSender.id;
    const [request] = await client
      .insert(friendshipTable)
      .values(createFriendshipRowFixture({ followerId: firstSenderId, followingId: receiverId }))
      .returning();
    if (request === undefined) {
      throw new Error("친구 요청 fixture가 생성되지 않았습니다.");
    }
    requestId = request.id;
    const { transactionHost, uow } = createDatabaseTransactionFixture(client);
    const friendshipRepository = new DrizzleFriendshipRepository(transactionHost);
    const cache: FriendshipCachePort = {
      findMutualFriend: async () => null,
      setMutualFriend: async () => {},
      invalidateMutualFriend: async () => {},
      wrapMutualFriendIds: async (_userId, read) => read(),
      invalidateMutualFriendIds: async () => {},
      wrapFriendCount: async (_userId, read) => read(),
      invalidateFriendCount: async () => {},
    };
    const notifier: FriendshipNotifierPort = {
      async notifyFollowNew() {},
      async notifyFollowMutual() {
        mutualNotifications++;
      },
      async notifyFirstFriendMilestone() {
        milestoneNotifications++;
      },
    };
    const logger = { log() {}, debug() {}, warn() {}, error() {} };
    acceptFriendRequest = new AcceptFriendRequestUseCase({
      unitOfWork: uow,
      mutationLock: new PostgresMutationLockAdapter(transactionHost),
      friendshipRepository,
      friendReader: new DrizzleFriendReader(
        transactionHost,
        new DrizzleUserBriefReader(transactionHost),
      ),
      profileReader: new FriendProfileReaderAdapter(new DrizzleUserBriefReader(transactionHost)),
      cache,
      notifier,
      notifyFirstFriendMilestone: new NotifyFirstFriendMilestoneUseCase({
        friendshipRepository,
        notifier,
      }),
      clock: new DateClock(),
      logger,
    });
  });

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    await database.stop();
  });

  async function hold(kind: "request" | "receiver") {
    const acquired = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const holding = client.transaction(async (transaction) => {
      if (kind === "request") {
        await transaction
          .select({ id: friendshipTable.id })
          .from(friendshipTable)
          .where(eq(friendshipTable.id, requestId))
          .for("update");
      } else {
        await transaction
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, receiverId))
          .for("update");
      }
      acquired.resolve();
      await released.promise;
    });
    await Promise.race([
      acquired.promise,
      holding.then(() => {
        throw new Error("잠금 조기 종료");
      }),
    ]);
    return async () => {
      released.resolve();
      await holding;
    };
  }

  async function compete(
    kind: "request" | "receiver",
    first: () => Promise<unknown>,
    second: () => Promise<unknown>,
  ) {
    const release = await hold(kind);
    const outcomes = Promise.allSettled([first(), second()]);
    try {
      await vi.waitFor(
        async () => {
          const waiting = await client.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
          );
          expect(waiting.rows[0]?.count).toBe(2);
        },
        { timeout: 5000, interval: 10 },
      );
    } finally {
      await release();
      await outcomes;
    }
    return outcomes;
  }

  it("순차 재수락은 기존 FOLLOW0903 오류와 알림 1세트를 유지한다", async () => {
    // Given
    await acceptFriendRequest.execute({ userId: receiverId, requesterUserId: firstSenderId });

    // When
    const repeatedAcceptance = acceptFriendRequest.execute({
      userId: receiverId,
      requesterUserId: firstSenderId,
    });

    // Then
    await expect(repeatedAcceptance).rejects.toMatchObject({ errorCode: ErrorCode.FOLLOW_0903 });
    expect(mutualNotifications).toBe(1);
  });

  it("동일 요청 두 수락은 하나만 처리하고 친구 알림을 1세트 발행해야 한다", async () => {
    // Given

    // When
    const results = await compete(
      "request",
      () => acceptFriendRequest.execute({ userId: receiverId, requesterUserId: firstSenderId }),
      () => acceptFriendRequest.execute({ userId: receiverId, requesterUserId: firstSenderId }),
    );
    const accepted = await client.query.friendship.findMany({
      columns: { id: true },
      where: { status: "ACCEPTED" },
    });
    process.stdout.write(
      "FRIENDS_ACCEPT_RESULT " +
        JSON.stringify({
          scenario: "same-request",
          fulfilled: results.filter((result) => result.status === "fulfilled").length,
          rejected: results.filter((result) => result.status === "rejected").length,
          acceptedRows: accepted.length,
          mutualNotifications,
          milestoneNotifications,
          observedBlockedRequests: 2,
        }) +
        "\n",
    );

    // Then
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toEqual([
      { status: "rejected", reason: expect.objectContaining({ errorCode: ErrorCode.FOLLOW_0903 }) },
    ]);
    expect(accepted).toHaveLength(2);
    expect(mutualNotifications).toBe(1);
    // 요청한 사람은 친구 성립 알림을 받아 첫 친구 알림은 수락한 사람만 받는다
    expect(milestoneNotifications).toBe(1);
  });

  it("서로 다른 요청 두 수락은 사용자 친구 sortOrder가 겹치지 않아야 한다", async () => {
    // Given
    await client
      .insert(friendshipTable)
      .values(createFriendshipRowFixture({ followerId: secondSenderId, followingId: receiverId }));

    // When
    const results = await compete(
      "receiver",
      () => acceptFriendRequest.execute({ userId: receiverId, requesterUserId: firstSenderId }),
      () => acceptFriendRequest.execute({ userId: receiverId, requesterUserId: secondSenderId }),
    );
    const accepted = await client.query.friendship.findMany({
      columns: { sortOrder: true },
      where: { followerId: receiverId, status: "ACCEPTED" },
    });
    process.stdout.write(
      "FRIENDS_ACCEPT_RESULT " +
        JSON.stringify({
          scenario: "distinct-requesters",
          fulfilled: results.filter((result) => result.status === "fulfilled").length,
          acceptedRows: accepted.length,
          sortOrders: accepted.map((row) => row.sortOrder),
          uniqueSortOrders: new Set(accepted.map((row) => row.sortOrder)).size,
          observedBlockedRequests: 2,
        }) +
        "\n",
    );

    // Then
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    expect(accepted.map((row) => row.sortOrder).sort((first, second) => first - second)).toEqual([
      0, 1,
    ]);
    expect(mutualNotifications).toBe(2);
  });
});
