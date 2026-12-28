import { randomUUID } from "node:crypto";

import { ErrorCode } from "@aido/api/errors";
import { TransactionHost } from "@nestjs-cls/transactional";
import { and, eq, sql } from "drizzle-orm";
import { omit } from "es-toolkit";

import { TodoCommentLikeRepositoryPort } from "#api/modules/engagement/todo-comment-likes/application/ports/todo-comment-like.repository.port";
import { TodoCommentNotificationPort } from "#api/modules/engagement/todo-comments/application/ports/todo-comment-notification.port";
import { TodoCommentRepositoryPort } from "#api/modules/engagement/todo-comments/application/ports/todo-comment.repository.port";
import { GetTodoConversationUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/get-todo-conversation.use-case";
import { GetTodoDetailsUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/get-todo-details.use-case";
import { LikeTodoCommentUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/like-todo-comment.use-case";
import { ListTodoCommentThreadsUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/list-todo-comment-threads.use-case";
import { UnlikeTodoCommentUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/unlike-todo-comment.use-case";
import { WriteTodoCommentChainUseCase } from "#api/modules/engagement/todo-comments/application/use-cases/write-todo-comment-chain.use-case";
import { TodoComment } from "#api/modules/engagement/todo-comments/domain/todo-comment.aggregate";
import { DrizzleTodoCommentRepository } from "#api/modules/engagement/todo-comments/infrastructure/persistence/drizzle-todo-comment.repository";
import { NotificationCachePort } from "#api/modules/notification/notifications/application/ports/notification-cache.port";
import { NotificationId } from "#api/modules/notification/notifications/domain/notification-id.vo";
import { PushDispatchRepositoryPort } from "#api/modules/notification/push-dispatches/application/ports/push-dispatch.repository.port";
import { PublishPushDeliveryAfterCommitUseCase } from "#api/modules/notification/push-dispatches/application/use-cases/publish-push-delivery-after-commit.use-case";
import { PublishPushDeliveryOutboxUseCase } from "#api/modules/notification/push-dispatches/application/use-cases/publish-push-delivery-outbox.use-case";
import { PushDispatchId } from "#api/modules/notification/push-dispatches/domain/push-dispatch-id.vo";
import { PushDispatch } from "#api/modules/notification/push-dispatches/domain/push-dispatch.aggregate";
import { databaseSqlState } from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import {
  friendship as friendshipTable,
  notification,
  pushDispatch,
  pushDispatchOutbox,
  todo,
  todoCategory,
  todoComment,
  todoCommentLike,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { createFriendshipRowFixture } from "#test/fixtures/social/social-row.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const AT = new Date("2027-01-08T12:00:00.000Z");
let statements: string[] | null = null;

// 없는 알림을 가리키게 바꿔 발송 저장에서 외래 키 오류를 낸다
function withMissingNotification(dispatch: PushDispatch): PushDispatch {
  const primitives = dispatch.toPrimitives();
  return PushDispatch.create({
    id: PushDispatchId.reconstitute(primitives.id),
    notificationId: NotificationId.reconstitute(-1),
    recipientId: UserId.reconstitute(primitives.recipientId),
    purpose: primitives.purpose,
    campaignKey: primitives.campaignKey,
    variantId: primitives.variantId,
    deliveryMode: primitives.deliveryMode,
    force: primitives.force,
    now: primitives.stagedAt,
  });
}

describe("Engagement 댓글 실제 PostgreSQL 회귀", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let userId: string;
  let authorId: string;
  let todoId: number;
  let roots: string[];
  let focusId: string;
  let repository: TodoCommentRepositoryPort;
  let likeRepository: TodoCommentLikeRepositoryPort;
  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) =>
        createTestClient(url, { max: 4 }, (statement) => {
          if (statements !== null) {
            statements.push(statement);
          }
        }),
    });
    client = await database.start();
    context = await createE2eApp({ testDatabase: database });
    repository = context.module.get(TodoCommentRepositoryPort);
    likeRepository = context.module.get(TodoCommentLikeRepositoryPort);
  });
  beforeEach(async () => {
    statements = null;
    await context.reset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AT);
    const owner = createUserRowFixture();
    const author = createUserRowFixture();
    await client.insert(userTable).values([owner, author]);
    userId = owner.id;
    authorId = author.id;
    await client.insert(friendshipTable).values([
      createFriendshipRowFixture({
        followerId: userId,
        followingId: authorId,
        status: "ACCEPTED",
      }),
      createFriendshipRowFixture({
        followerId: authorId,
        followingId: userId,
        status: "ACCEPTED",
      }),
    ]);
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
      .returning({ id: todoCategory.id });
    if (category === undefined) {
      throw new Error("category fixture missing");
    }
    const [createdTodo] = await client
      .insert(todo)
      .values(
        omit(
          createTodoRowFixture({
            userId,
            categoryId: category.id,
            visibility: "PUBLIC",
            startDate: Temporal.PlainDate.from("2027-01-08"),
            sortOrder: 0,
            commentCount: 9,
          }),
          ["id"],
        ),
      )
      .returning({ id: todo.id });
    if (createdTodo === undefined) {
      throw new Error("todo fixture missing");
    }
    todoId = createdTodo.id;
    roots = [];
    focusId = "";
    for (let index = 0; index < 3; index++) {
      const rootId = createEntityId();
      const childId = createEntityId();
      const grandId = createEntityId();
      roots.push(rootId);
      await client.insert(todoComment).values({
        id: rootId,
        todoId,
        authorId,
        clientRequestId: randomUUID(),
        content: `루트 ${index}`,
        replyCount: 2,
        createdAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime() + index * 1000),
        updatedAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
      });
      await client.insert(todoComment).values({
        id: childId,
        todoId,
        authorId: userId,
        clientRequestId: randomUUID(),
        content: `답글 ${index}`,
        parentId: rootId,
        replyToCommentId: rootId,
        createdAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime() + index * 1000 + 100),
        updatedAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
      });
      await client.insert(todoComment).values({
        id: grandId,
        todoId,
        authorId,
        clientRequestId: randomUUID(),
        content: `하위 답글 ${index}`,
        parentId: rootId,
        replyToCommentId: childId,
        createdAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime() + index * 1000 + 200),
        updatedAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
      });
      if (index === 0) {
        focusId = grandId;
      }
    }
  });
  afterEach(() => {
    statements = null;
    vi.useRealTimers();
  });
  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database.stop();
    }
  });
  async function measure<T>(work: () => Promise<T>) {
    statements = [];
    const result = await work();
    const executed = statements.filter(
      (statement) => !/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|SET)\b/i.test(statement),
    );
    statements = null;
    return { result, count: executed.length };
  }
  it("묶음이 1개든 3개든 목록은 같은 수의 쿼리로 읽는다", async () => {
    // Given
    const threads = context.module.get(ListTodoCommentThreadsUseCase);

    // When
    const one = await measure(() =>
      threads.execute({
        todoId,
        viewerId: userId,
        sort: "POPULAR",
        size: 1,
        page: { kind: "FIRST" },
      }),
    );
    const three = await measure(() =>
      threads.execute({
        todoId,
        viewerId: userId,
        sort: "POPULAR",
        size: 3,
        page: { kind: "FIRST" },
      }),
    );

    // Then
    expect(one.count).toBe(5);
    expect(three.count).toBe(5);
    expect(one.result.items).toHaveLength(1);
    expect(three.result.items).toHaveLength(3);
  });

  it("대화와 답글의 답글 focus 조회도 전체 작성자와 좋아요를 일괄 조회한다", async () => {
    // Given
    const conversation = context.module.get(GetTodoConversationUseCase);

    // When
    const normal = await measure(() =>
      conversation.execute({ todoId, viewerId: userId, sort: "LATEST", size: 9 }),
    );
    const focus = await measure(() =>
      conversation.execute({
        todoId,
        viewerId: userId,
        sort: "LATEST",
        size: 1,
        focusCommentId: focusId,
      }),
    );

    // Then
    expect(normal.count).toBe(4);
    expect(normal.result.items).toHaveLength(9);
    expect(focus.count).toBe(5);
    expect(focus.result.items).toHaveLength(1);
    expect(focus.result.focus).toMatchObject({
      itemIndex: 0,
      precedingThreadComments: expect.any(Array),
    });
    expect(focus.result.focus?.precedingThreadComments).toHaveLength(1);
    expect(focus.result.items.at(0)?.id).toBe(focusId);
  });

  // 할 일·카테고리·항목은 planning 조회 포트가 한 번에, 주인 프로필은 engagement가 따로 읽는다
  it("할 일 소유자 상세는 할 일 1번·주인 프로필 1번으로 읽는다", async () => {
    // Given
    const getDetails = context.module.get(GetTodoDetailsUseCase);

    // When
    const measured = await measure(() =>
      getDetails.execute({ todoId, viewerId: userId, timezone: "UTC" }),
    );

    // Then
    expect(measured.count).toBe(2);
    expect(measured.result).toMatchObject({ commentCount: 9 });
  });

  async function notificationTableCounts(source: Pick<typeof client, "$count">) {
    return [
      await source.$count(notification),
      await source.$count(pushDispatch),
      await source.$count(pushDispatchOutbox),
    ];
  }

  it("알림 완료 표시가 외래 키 오류로 실패하면 알림과 outbox와 커밋 후 작업을 취소하고 원래 좋아요는 보존한다", async () => {
    // Given
    const commentId = roots[0];
    if (commentId === undefined) {
      throw new Error("root fixture missing");
    }
    const like = context.module.get(LikeTodoCommentUseCase);
    const transactionHost =
      context.module.get<TransactionHost<DrizzleTransactionalAdapter>>(TransactionHost);
    const publication = vi.spyOn(context.module.get(PublishPushDeliveryOutboxUseCase), "execute");
    const registration = vi.spyOn(
      context.module.get(PublishPushDeliveryAfterCommitUseCase),
      "execute",
    );
    const cache = context.module.get<NotificationCachePort>(NotificationCachePort);
    const invalidation = vi.spyOn(cache, "invalidateUnreadCounts");
    let stagedCounts: number[] = [];
    let markerSqlState: string | undefined;
    const saveLike = likeRepository.save.bind(likeRepository);
    let hasFailed = false;
    vi.spyOn(likeRepository, "save").mockImplementation(async (savedLike) => {
      if (!savedLike.hasBeenNotified() || hasFailed) {
        return saveLike(savedLike);
      }
      hasFailed = true;
      stagedCounts = await notificationTableCounts(transactionHost.tx);
      try {
        await transactionHost.tx.insert(todoCommentLike).values({
          commentId: createEntityId(),
          userId,
          isActive: true,
          updatedAt: Temporal.Now.instant(),
        });
      } catch (error) {
        markerSqlState = databaseSqlState(error);
        throw error;
      }
    });

    // When
    const first = await like.execute({ todoId, commentId, userId });

    // Then
    expect(markerSqlState).toBe("23503");
    expect(stagedCounts).toEqual([1, 1, 1]);
    expect(registration).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ commentId, isLiked: true, likeCount: 1 });
    expect(
      await client.query.todoCommentLike.findFirst({ where: { commentId, userId } }),
    ).toMatchObject({ isActive: true, notifiedAt: null });
    expect(await client.query.todoComment.findFirst({ where: { id: commentId } })).toMatchObject({
      likeCount: 1,
    });
    expect(await notificationTableCounts(client)).toEqual([0, 0, 0]);
    expect(publication).not.toHaveBeenCalled();
    expect(invalidation).not.toHaveBeenCalled();

    // When
    const retry = await like.execute({ todoId, commentId, userId });
    await like.execute({ todoId, commentId, userId });

    // Then
    expect(retry).toEqual(first);
    expect(await notificationTableCounts(client)).toEqual([1, 1, 1]);
    expect(
      await client.query.todoCommentLike.findFirst({ where: { commentId, userId } }),
    ).toMatchObject({ notifiedAt: expect.any(Temporal.Instant) });
    expect(publication).toHaveBeenCalledTimes(1);
    expect(invalidation).toHaveBeenCalledTimes(1);
  });

  it("푸시 준비 단계가 외래 키 오류로 실패해도 원래 좋아요만 남기고 저장 중인 알림을 취소한다", async () => {
    // Given
    const commentId = roots[0];
    if (commentId === undefined) {
      throw new Error("root fixture missing");
    }
    const transactionHost =
      context.module.get<TransactionHost<DrizzleTransactionalAdapter>>(TransactionHost);
    const dispatchRepository = context.module.get(PushDispatchRepositoryPort);
    const saveAll = dispatchRepository.saveAll.bind(dispatchRepository);
    const publication = vi.spyOn(context.module.get(PublishPushDeliveryOutboxUseCase), "execute");
    let stagedNotificationCount = 0;
    let stagingSqlState: string | undefined;
    vi.spyOn(dispatchRepository, "saveAll").mockImplementationOnce(async (dispatches) => {
      stagedNotificationCount = await transactionHost.tx.$count(notification);
      try {
        return await saveAll(dispatches.map(withMissingNotification));
      } catch (error) {
        stagingSqlState = databaseSqlState(error);
        throw error;
      }
    });

    // When
    const result = await context.module
      .get(LikeTodoCommentUseCase)
      .execute({ todoId, commentId, userId });

    // Then
    expect(stagedNotificationCount).toBe(1);
    expect(stagingSqlState).toBe("23503");
    expect(result).toEqual({ commentId, isLiked: true, likeCount: 1 });
    expect(
      await client.query.todoCommentLike.findFirst({ where: { commentId, userId } }),
    ).toMatchObject({ isActive: true, notifiedAt: null });
    expect(await notificationTableCounts(client)).toEqual([0, 0, 0]);
    expect(publication).not.toHaveBeenCalled();
  });

  it("좋아요 알림을 저장하는 중의 취소 요청은 같은 댓글 잠금을 기다리고 다시 좋아요해도 알림이 중복되지 않는다", async () => {
    // Given
    const commentId = roots[0];
    if (commentId === undefined) {
      throw new Error("root fixture missing");
    }
    const adapter = context.module.get(TodoCommentNotificationPort);
    const notify = adapter.notifyCommentLiked.bind(adapter);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const notifySpy = vi
      .spyOn(adapter, "notifyCommentLiked")
      .mockImplementationOnce(async (input) => {
        entered.resolve();
        await release.promise;
        await notify(input);
      });
    const like = context.module.get(LikeTodoCommentUseCase);
    const first = like.execute({ todoId, commentId, userId });
    await Promise.race([
      entered.promise,
      first.then(() => {
        throw new Error("알림 진입 이전 완료");
      }),
    ]);

    // When
    const cancellation = context.module
      .get(UnlikeTodoCommentUseCase)
      .execute({ todoId, commentId, userId });
    try {
      await vi.waitFor(
        async () => {
          const { rows } = await client.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
          );
          expect(rows.at(0)?.count).toBe(1);
        },
        { timeout: 5000, interval: 10 },
      );
    } finally {
      release.resolve();
      await first;
      await cancellation;
    }
    await like.execute({ todoId, commentId, userId });

    // Then
    expect(notifySpy).toHaveBeenCalledTimes(1);
    expect(
      await client.query.todoComment.findFirst({
        columns: { likeCount: true },
        where: { id: commentId },
      }),
    ).toEqual({ likeCount: 1 });
    expect(
      await client.query.todoCommentLike.findFirst({ where: { commentId, userId } }),
    ).toMatchObject({ isActive: true, notifiedAt: expect.any(Temporal.Instant) });
    expect(await client.$count(notification)).toBe(1);
  });

  it("친구의 비공개 할 일에는 댓글을 저장하지 않는다", async () => {
    // Given
    await client.update(todo).set({ visibility: "PRIVATE" }).where(eq(todo.id, todoId));
    const clientRequestId = randomUUID();

    // When
    const outcome = context.module.get(WriteTodoCommentChainUseCase).execute({
      todoId,
      authorId,
      parentId: null,
      items: [{ clientRequestId, content: "권한이 없는 댓글" }],
    });

    // Then
    await expect(outcome).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0801 });
    expect(await client.$count(todoComment, eq(todoComment.clientRequestId, clientRequestId))).toBe(
      0,
    );
  });

  it("다른 작성기와 unique 경합한 뒤 권한이 사라지면 저장된 댓글을 다시 보내도 거부한다", async () => {
    // Given
    const clientRequestId = randomUUID();
    const winnerId = createEntityId();
    const outside = new DrizzleTodoCommentRepository(
      createDatabaseTransactionFixture(client).transactionHost,
    );
    const saveAll = repository.saveAll.bind(repository);
    vi.spyOn(repository, "saveAll").mockImplementationOnce(async (comments) => {
      const [comment] = comments;
      if (comment == null) {
        throw new Error("경합할 댓글이 없습니다.");
      }
      // 다른 작성기가 같은 멱등 키로 다른 id의 글을 먼저 커밋한다
      await outside.save(TodoComment.reconstitute({ ...comment.toPrimitives(), id: winnerId }));
      await client
        .delete(friendshipTable)
        .where(
          and(eq(friendshipTable.followerId, userId), eq(friendshipTable.followingId, authorId)),
        );
      await client
        .delete(friendshipTable)
        .where(
          and(eq(friendshipTable.followerId, authorId), eq(friendshipTable.followingId, userId)),
        );
      return saveAll(comments);
    });

    // When
    const outcome = context.module.get(WriteTodoCommentChainUseCase).execute({
      todoId,
      authorId,
      parentId: null,
      items: [{ clientRequestId, content: "권한이 사라진 댓글" }],
    });

    // Then
    await expect(outcome).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0801 });
    expect(
      await client.query.todoComment.findMany({
        columns: { id: true },
        where: { clientRequestId },
      }),
    ).toEqual([{ id: winnerId }]);
  });
});
