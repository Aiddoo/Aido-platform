import { ErrorCode } from "@aido/api/errors";
import { sql } from "drizzle-orm";
import { omit } from "es-toolkit";

import { DrizzleUserBriefReader } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user-brief.reader";
import { DrizzleUserSearchReader } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user-search.reader";
import { DrizzleTodoBriefReader } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-brief.reader";
import { SendCheerUseCase } from "#api/modules/social/cheers/application/use-cases/send-cheer.use-case";
import { DrizzleCheerReader } from "#api/modules/social/cheers/infrastructure/persistence/drizzle-cheer.reader";
import { DrizzleCheerRepository } from "#api/modules/social/cheers/infrastructure/persistence/drizzle-cheer.repository";
import { FriendshipLockKeys } from "#api/modules/social/friendships/application/friendships.lock-keys";
import type { FriendshipNotifierPort } from "#api/modules/social/friendships/application/ports/friendship-notifier.port";
import { AcceptFriendRequestUseCase } from "#api/modules/social/friendships/application/use-cases/accept-friend-request.use-case";
import { NotifyFirstFriendMilestoneUseCase } from "#api/modules/social/friendships/application/use-cases/notify-first-friend-milestone.use-case";
import { SendFriendRequestUseCase } from "#api/modules/social/friendships/application/use-cases/send-friend-request.use-case";
import { SeverFriendshipUseCase } from "#api/modules/social/friendships/application/use-cases/sever-friendship.use-case";
import { UserSearchTerm } from "#api/modules/social/friendships/domain/user-search-term.vo";
import { FriendProfileReaderAdapter } from "#api/modules/social/friendships/infrastructure/adapters/friend-profile-reader.adapter";
import { FriendshipSeveranceAdapter } from "#api/modules/social/friendships/infrastructure/adapters/friendship-severance.adapter";
import { MutualFriendReaderAdapter } from "#api/modules/social/friendships/infrastructure/adapters/mutual-friend-reader.adapter";
import { DrizzleFriendReader } from "#api/modules/social/friendships/infrastructure/persistence/drizzle-friend.reader";
import { DrizzleFriendshipRepository } from "#api/modules/social/friendships/infrastructure/persistence/drizzle-friendship.repository";
import { FriendSearchReaderAdapter } from "#api/modules/social/friendships/infrastructure/persistence/friend-search-reader.adapter";
import { NudgeId } from "#api/modules/social/nudges/domain/nudge-id.vo";
import { DrizzleNudgeReader } from "#api/modules/social/nudges/infrastructure/persistence/drizzle-nudge.reader";
import { BlockUserUseCase } from "#api/modules/social/user-blocks/application/use-cases/block-user.use-case";
import { DrizzleUserBlockReader } from "#api/modules/social/user-blocks/infrastructure/persistence/drizzle-user-block.reader";
import { DrizzleUserBlockRepository } from "#api/modules/social/user-blocks/infrastructure/persistence/drizzle-user-block.repository";
import { requireRecord } from "#api/platform/database/database-error.util";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import {
  cheer,
  friendship as friendshipTable,
  nudge,
  todo,
  todoCategory,
  user,
  userBlock,
} from "#api/platform/database/schema/index";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { DateClock } from "#test/doubles/platform/date-clock";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { RecordingAfterCommitRegistry } from "#test/doubles/platform/recording-after-commit-registry";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { FakeFriendshipCache } from "#test/doubles/social/fake-friendship-cache";
import { PassThroughCountCache } from "#test/doubles/social/pass-through-count-cache";
import { RecordingCheerNotifier } from "#test/doubles/social/recording-cheer-notifier";
import { StubCheerLimitReader } from "#test/doubles/social/stub-cheer-limit-reader";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import {
  createCheerRowFixture,
  createFriendshipRowFixture,
  createNudgeRowFixture,
} from "#test/fixtures/social/social-row.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const BLOCK_TIME = new Date("2027-01-08T12:00:00Z");

describe("사용자 차단 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let meId: string;
  let otherId: string;
  let otherTag: string;
  let blockUser: BlockUserUseCase;
  let blockUnitOfWork: UnitOfWorkPort;
  let acceptFriendRequest: AcceptFriendRequestUseCase;
  let sendFriendRequest: SendFriendRequestUseCase;
  let friendSearchReader: FriendSearchReaderAdapter;
  let blockReader: DrizzleUserBlockReader;
  let nudgeReader: DrizzleNudgeReader;
  let cheerReader: DrizzleCheerReader;

  beforeAll(async () => {
    database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 6 }) });
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BLOCK_TIME);
    const me = createUserRowFixture();
    const other = createUserRowFixture();
    await client.insert(user).values([
      { ...me, status: "ACTIVE" },
      { ...other, status: "ACTIVE" },
    ]);
    meId = me.id;
    otherId = other.id;
    otherTag = other.userTag;

    const { transactionHost, uow } = createDatabaseTransactionFixture(client);
    const mutationLock = new PostgresMutationLockAdapter(transactionHost);
    blockUnitOfWork = uow;
    const cache = new FakeFriendshipCache();
    const notifier: FriendshipNotifierPort = {
      async notifyFollowNew() {},
      async notifyFollowMutual() {},
      async notifyFirstFriendMilestone() {},
    };
    const logger = { log() {}, debug() {}, warn() {}, error() {} };
    const friendshipRepository = new DrizzleFriendshipRepository(transactionHost);
    const profileReader = new FriendProfileReaderAdapter(
      new DrizzleUserBriefReader(transactionHost),
    );
    friendSearchReader = new FriendSearchReaderAdapter(
      new DrizzleUserSearchReader(transactionHost),
      new DrizzleFriendReader(transactionHost, new DrizzleUserBriefReader(transactionHost)),
    );
    const blockRepository = new DrizzleUserBlockRepository(transactionHost);
    blockReader = new DrizzleUserBlockReader(transactionHost);
    nudgeReader = new DrizzleNudgeReader(
      transactionHost,
      new DrizzleUserBriefReader(transactionHost),
      new DrizzleTodoBriefReader(transactionHost),
    );
    cheerReader = new DrizzleCheerReader(
      transactionHost,
      new DrizzleUserBriefReader(transactionHost),
    );
    const clock = new DateClock();
    const notifyFirstFriendMilestone = new NotifyFirstFriendMilestoneUseCase({
      friendshipRepository,
      notifier,
    });
    blockUser = new BlockUserUseCase({
      nudgeCountCache: new PassThroughCountCache(),
      cheerCountCache: new PassThroughCountCache(),
      userBlockRepository: blockRepository,
      userBriefReader: new DrizzleUserBriefReader(transactionHost),
      unitOfWork: uow,
      mutationLock,
      friendshipSeverance: new FriendshipSeveranceAdapter(
        new SeverFriendshipUseCase({
          unitOfWork: uow,
          mutationLock,
          afterCommit: new RecordingAfterCommitRegistry(),
          friendshipRepository,
          cache,
        }),
      ),
      clock: new FixedClock(instantFromDate(BLOCK_TIME)),
      logger,
    });
    acceptFriendRequest = new AcceptFriendRequestUseCase({
      unitOfWork: uow,
      mutationLock,
      friendshipRepository,
      friendReader: new DrizzleFriendReader(
        transactionHost,
        new DrizzleUserBriefReader(transactionHost),
      ),
      profileReader,
      cache,
      notifier,
      notifyFirstFriendMilestone,
      clock,
      logger,
    });
    sendFriendRequest = new SendFriendRequestUseCase({
      unitOfWork: uow,
      mutationLock,
      friendshipRepository,
      profileReader,
      limitReader: {
        readLimitInTransaction: async () => null,
        readFeatureQuotaInTransaction: async () => {
          throw new Error("친구 한도가 없으면 한도 오류 featureQuota를 읽지 않는다");
        },
      },
      blockReader,
      cache,
      notifier,
      notifyFirstFriendMilestone,
      clock,
      logger,
    });
  });

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    await database.stop();
  });

  async function countFollowsBetween(): Promise<number> {
    const rows = await client
      .select({ followerId: friendshipTable.followerId, followingId: friendshipTable.followingId })
      .from(friendshipTable);
    return rows.filter(
      (row) =>
        (row.followerId === meId && row.followingId === otherId) ||
        (row.followerId === otherId && row.followingId === meId),
    ).length;
  }

  async function waitForLocks(expected: number): Promise<void> {
    await vi.waitFor(
      async () => {
        const waiting = await client.execute<{ count: number }>(
          sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
        );
        expect(waiting.rows[0]?.count).toBe(expected);
      },
      { timeout: 5000, interval: 10 },
    );
  }

  /** 두 사람의 친구 쌍 잠금을 잡아 두 요청이 실제로 같은 잠금 앞에서 기다리게 한다. */
  async function compete(first: () => Promise<unknown>, second: () => Promise<unknown>) {
    const acquired = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const pairKey = FriendshipLockKeys.pair(
      UserId.reconstitute(meId),
      UserId.reconstitute(otherId),
    );
    const holding = client.transaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))`);
      acquired.resolve();
      await released.promise;
    });
    await acquired.promise;
    const outcomes = Promise.allSettled([first(), second()]);
    try {
      await waitForLocks(2);
    } finally {
      released.resolve();
      await holding;
    }
    return outcomes;
  }

  it("응원을 보내기 전에 시작된 차단이 커밋되면 응원과 알림을 저장하지 않는다", async () => {
    // Given
    await client
      .insert(friendshipTable)
      .values([
        createFriendshipRowFixture({ followerId: meId, followingId: otherId, status: "ACCEPTED" }),
        createFriendshipRowFixture({ followerId: otherId, followingId: meId, status: "ACCEPTED" }),
      ]);
    const { transactionHost, uow } = createDatabaseTransactionFixture(client);
    const mutualFriendReader = new MutualFriendReaderAdapter(
      new DrizzleFriendshipRepository(transactionHost),
      new FriendProfileReaderAdapter(new DrizzleUserBriefReader(transactionHost)),
      new FakeFriendshipCache(),
    );
    const notifier = new RecordingCheerNotifier();
    const sendCheer = new SendCheerUseCase({
      unitOfWork: uow,
      mutationLock: new PostgresMutationLockAdapter(transactionHost),
      cheerRepository: new DrizzleCheerRepository(transactionHost),
      limitReader: new StubCheerLimitReader(null),
      mutualFriendReader,
      notifier,
      countCache: new PassThroughCountCache(),
      clock: new DateClock(),
      logger: new SilentLogger(),
    });
    expect(
      await mutualFriendReader.isMutualFriend(
        UserId.reconstitute(meId),
        UserId.reconstitute(otherId),
      ),
    ).toBe(true);

    // When
    const { outcomes } = await blockUnitOfWork.run(async () => {
      await blockUser.execute({ blockerId: otherId, blockedId: meId });
      const sending = sendCheer.execute({ senderId: meId, receiverId: otherId, timezone: "UTC" });
      const results = Promise.allSettled([sending]);
      await waitForLocks(1);
      return { outcomes: results };
    });

    // Then
    expect(await outcomes).toMatchObject([
      { status: "rejected", reason: { errorCode: ErrorCode.CHEER_1203 } },
    ]);
    expect(await client.$count(cheer)).toBe(0);
    expect(notifier.sent).toEqual([]);
  });

  it("대기 중인 친구 요청을 수락하는 동안 차단해도 차단 뒤에는 친구 관계가 남지 않는다", async () => {
    // Given
    await client
      .insert(friendshipTable)
      .values(createFriendshipRowFixture({ followerId: otherId, followingId: meId }));

    // When
    const [acceptance, block] = await compete(
      () => acceptFriendRequest.execute({ userId: meId, requesterUserId: otherId }),
      () => blockUser.execute({ blockerId: otherId, blockedId: meId }),
    );

    // Then
    expect(block?.status).toBe("fulfilled");
    if (acceptance?.status === "rejected") {
      expect(acceptance.reason).toMatchObject({ errorCode: ErrorCode.FOLLOW_0903 });
    }
    expect(await countFollowsBetween()).toBe(0);
    expect(
      await blockReader.getRelation(UserId.reconstitute(meId), UserId.reconstitute(otherId)),
    ).toEqual({
      isBlocking: false,
      isBlockedBy: true,
    });
  });

  it("친구 요청을 보내는 동안 상대가 나를 차단하면 요청이 남지 않는다", async () => {
    // When
    const [request, block] = await compete(
      () => sendFriendRequest.execute({ userId: meId, targetUserId: otherId }),
      () => blockUser.execute({ blockerId: otherId, blockedId: meId }),
    );

    // Then
    expect(block?.status).toBe("fulfilled");
    if (request?.status === "rejected") {
      expect(request.reason).toMatchObject({ errorCode: ErrorCode.FOLLOW_0905 });
    }
    expect(await countFollowsBetween()).toBe(0);
  });

  it("서로 동시에 차단하면 두 차단이 모두 남고 친구 관계가 끊긴다", async () => {
    // Given
    await client
      .insert(friendshipTable)
      .values([
        createFriendshipRowFixture({ followerId: meId, followingId: otherId, status: "ACCEPTED" }),
        createFriendshipRowFixture({ followerId: otherId, followingId: meId, status: "ACCEPTED" }),
      ]);

    // When
    const outcomes = await compete(
      () => blockUser.execute({ blockerId: meId, blockedId: otherId }),
      () => blockUser.execute({ blockerId: otherId, blockedId: meId }),
    );

    // Then
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await countFollowsBetween()).toBe(0);
    expect(
      await blockReader.getRelation(UserId.reconstitute(meId), UserId.reconstitute(otherId)),
    ).toEqual({
      isBlocking: true,
      isBlockedBy: true,
    });
  });

  it("같은 사용자를 동시에 두 번 차단해도 차단 행은 하나다", async () => {
    // When
    const outcomes = await compete(
      () => blockUser.execute({ blockerId: meId, blockedId: otherId }),
      () => blockUser.execute({ blockerId: meId, blockedId: otherId }),
    );

    // Then
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
    const blocks = await client.select({ id: userBlock.id }).from(userBlock);
    expect(blocks).toHaveLength(1);
  });

  it("차단하면 서로의 콕·응원 기록과 개수, 사용자 검색에서 상대가 빠진다", async () => {
    // Given
    const [category] = await client
      .insert(todoCategory)
      .values(createTodoCategoryRowFixture({ userId: meId, sortOrder: 0 }))
      .returning();
    const categoryId = requireRecord(category).id;
    const [createdTodo] = await client
      .insert(todo)
      .values(omit(createTodoRowFixture({ userId: meId, categoryId, sortOrder: 0 }), ["id"]))
      .returning();
    const todoId = requireRecord(createdTodo).id;
    await client
      .insert(nudge)
      .values(omit(createNudgeRowFixture({ senderId: otherId, receiverId: meId, todoId }), ["id"]));
    await client
      .insert(cheer)
      .values(omit(createCheerRowFixture({ senderId: meId, receiverId: otherId }), ["id"]));
    await blockUser.execute({ blockerId: meId, blockedId: otherId });

    // When
    const [receivedNudges, unreadNudges, sentCheers, cheersSeenByBlocked, searchResults] =
      await Promise.all([
        nudgeReader.listReceived({
          userId: UserId.reconstitute(meId),
          afterNudgeId: null,
          size: 10,
        }),
        nudgeReader.countUnreadReceived(UserId.reconstitute(meId)),
        cheerReader.listSent({
          userId: UserId.reconstitute(meId),
          afterCheerId: null,
          size: 10,
        }),
        cheerReader.listReceived({
          userId: UserId.reconstitute(otherId),
          afterCheerId: null,
          size: 10,
        }),
        friendSearchReader.searchFirstPage({
          viewerId: UserId.reconstitute(meId),
          term: UserSearchTerm.create(otherTag),
          limit: 10,
        }),
      ]);

    // Then
    expect(receivedNudges.items).toEqual([]);
    expect(unreadNudges).toBe(0);
    expect(sentCheers.items).toEqual([]);
    expect(cheersSeenByBlocked.items).toEqual([]);
    expect(searchResults).toEqual({ results: [], totalCount: 0 });
    expect(
      await friendSearchReader.countUsers({
        viewerId: UserId.reconstitute(otherId),
        term: UserSearchTerm.reconstitute(""),
      }),
    ).toBe(0);
  });

  it("차단하면 콕 하나를 열어도 보낸 사람·받은 사람 모두에게 없는 콕이다", async () => {
    // Given
    const [category] = await client
      .insert(todoCategory)
      .values(createTodoCategoryRowFixture({ userId: meId, sortOrder: 0 }))
      .returning();
    const categoryId = requireRecord(category).id;
    const [createdTodo] = await client
      .insert(todo)
      .values(omit(createTodoRowFixture({ userId: meId, categoryId, sortOrder: 0 }), ["id"]))
      .returning();
    const todoId = requireRecord(createdTodo).id;
    const [createdNudge] = await client
      .insert(nudge)
      .values(omit(createNudgeRowFixture({ senderId: otherId, receiverId: meId, todoId }), ["id"]))
      .returning();
    const nudgeId = requireRecord(createdNudge).id;
    const [receivedBeforeBlock, sentBeforeBlock] = await Promise.all([
      nudgeReader.findInteraction(NudgeId.reconstitute(nudgeId), UserId.reconstitute(meId)),
      nudgeReader.findInteraction(NudgeId.reconstitute(nudgeId), UserId.reconstitute(otherId)),
    ]);
    await blockUser.execute({ blockerId: meId, blockedId: otherId });

    // When
    const [receivedAfterBlock, sentAfterBlock] = await Promise.all([
      nudgeReader.findInteraction(NudgeId.reconstitute(nudgeId), UserId.reconstitute(meId)),
      nudgeReader.findInteraction(NudgeId.reconstitute(nudgeId), UserId.reconstitute(otherId)),
    ]);

    // Then
    expect(receivedBeforeBlock?.id).toBe(nudgeId);
    expect(sentBeforeBlock?.id).toBe(nudgeId);
    expect(receivedAfterBlock).toBeNull();
    expect(sentAfterBlock).toBeNull();
  });
});
