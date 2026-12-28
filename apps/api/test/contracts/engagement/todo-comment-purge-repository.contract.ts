import type { TodoCommentLikeRepositoryPort } from "#api/modules/engagement/todo-comment-likes/application/ports/todo-comment-like.repository.port";
import type { TodoCommentPurgeRepositoryPort } from "#api/modules/engagement/todo-comments/application/ports/todo-comment-purge.repository.port";
import type { TodoCommentRepositoryPort } from "#api/modules/engagement/todo-comments/application/ports/todo-comment.repository.port";
import { TodoCommentId } from "#api/modules/engagement/todo-comments/domain/todo-comment-id.vo";
import type { TodoCommentPrimitives } from "#api/modules/engagement/todo-comments/domain/todo-comment.aggregate";
import { DELETED_COMMENT_AUTHOR } from "#api/modules/engagement/todo-comments/domain/todo-comments.constants";
import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createTodoCommentLikeFixture } from "#test/fixtures/engagement/todo-comment-like.fixture";
import {
  createTodoCommentFixture,
  TODO_COMMENT_FIXTURE_FRIEND_ID,
  TODO_COMMENT_FIXTURE_NOW,
  TODO_COMMENT_FIXTURE_OWNER_ID,
  TODO_COMMENT_FIXTURE_TODO_ID,
  TODO_COMMENT_FIXTURE_VIEWER_ID,
} from "#test/fixtures/engagement/todo-comment.fixture";

export interface TodoCommentPurgeRepositories {
  readonly comments: TodoCommentRepositoryPort;
  readonly likes: TodoCommentLikeRepositoryPort;
  readonly purge: TodoCommentPurgeRepositoryPort;
}

const TODO_ID = TODO_COMMENT_FIXTURE_TODO_ID;
const OTHER_TODO_ID = TODO_COMMENT_FIXTURE_TODO_ID + 1;
const PURGED = UserId.reconstitute(TODO_COMMENT_FIXTURE_VIEWER_ID);
const PURGED_AT = TODO_COMMENT_FIXTURE_NOW.add({ hours: 1 });
const PURGED_REQUEST_ID = "ebabd30a-45ec-4907-9131-3db50d1d2fac";

const IDS = {
  head: "cm1purgehead0000000000001",
  purgedReply: "cm1purgereply000000000001",
  friendReply: "cm1purgefriendreply000001",
  likedOnly: "cm1purgelikedonly00000001",
  untouched: "cm1purgeuntouched00000001",
} as const;

async function seed(repositories: TodoCommentPurgeRepositories): Promise<void> {
  const save = (overrides: Partial<TodoCommentPrimitives>) =>
    repositories.comments.save(createTodoCommentFixture(overrides));
  await save({
    id: IDS.head,
    authorId: TODO_COMMENT_FIXTURE_FRIEND_ID,
    replyCount: 2,
    likeCount: 1,
  });
  await save({
    id: IDS.purgedReply,
    authorId: TODO_COMMENT_FIXTURE_VIEWER_ID,
    clientRequestId: PURGED_REQUEST_ID,
    parentId: IDS.head,
    replyToCommentId: IDS.head,
    requestFingerprint: "b".repeat(64),
    likeCount: 1,
  });
  await save({
    id: IDS.friendReply,
    authorId: TODO_COMMENT_FIXTURE_FRIEND_ID,
    parentId: IDS.head,
    replyToCommentId: IDS.purgedReply,
  });
  await save({ id: IDS.likedOnly, todoId: OTHER_TODO_ID, authorId: TODO_COMMENT_FIXTURE_OWNER_ID });
  await save({
    id: IDS.untouched,
    todoId: OTHER_TODO_ID + 1,
    authorId: TODO_COMMENT_FIXTURE_OWNER_ID,
  });
  await repositories.likes.save(createTodoCommentLikeFixture({ commentId: IDS.head }));
  await repositories.likes.save(
    createTodoCommentLikeFixture({ commentId: IDS.likedOnly, isActive: false }),
  );
  await repositories.likes.save(
    createTodoCommentLikeFixture({
      commentId: IDS.purgedReply,
      userId: TODO_COMMENT_FIXTURE_FRIEND_ID,
    }),
  );
}

/** 계정 정리 저장소 계약. 할 일 id 1·2·3과 세 사용자, 지운 댓글 작성자가 있어야 한다 */
export function describeTodoCommentPurgeRepositoryContract(
  createRepositories: () => Promise<TodoCommentPurgeRepositories>,
): void {
  describe("댓글 계정 정리 저장소 계약", () => {
    it("사용자가 쓰거나 좋아요한 글의 할 일과 그 할 일의 모든 글을 오름차순으로 계획한다", async () => {
      // Given
      const repositories = await createRepositories();
      await seed(repositories);

      // When
      const plan = await repositories.purge.planPurge(PURGED);

      // Then
      expect({
        affectedTodoIds: plan.affectedTodoIds.map((todoId) => todoId.value),
        commentIdsToLock: plan.commentIdsToLock.map((commentId) => commentId.value),
      }).toEqual({
        affectedTodoIds: [TODO_ID, OTHER_TODO_ID],
        commentIdsToLock: [IDS.head, IDS.purgedReply, IDS.friendReply, IDS.likedOnly].toSorted(),
      });
    });

    it("좋아요를 지우고 쓴 글을 묘비로 넘긴 뒤 좋아요·답글 수와 할 일 댓글 수를 다시 센다", async () => {
      // Given
      const repositories = await createRepositories();
      await seed(repositories);
      const plan = await repositories.purge.planPurge(PURGED);

      // When
      const counts = await repositories.purge.purge(PURGED, plan, PURGED_AT);

      // Then
      const find = (id: string, todoId = TODO_ID) =>
        repositories.comments.findByIdAndTodoId(
          TodoCommentId.reconstitute(id),
          TodoId.reconstitute(todoId),
        );
      const purgedReply = (await find(IDS.purgedReply))?.toPrimitives();
      expect(counts).toEqual([
        { todoId: TodoId.reconstitute(TODO_ID), commentCount: 2 },
        { todoId: TodoId.reconstitute(OTHER_TODO_ID), commentCount: 1 },
      ]);
      expect(purgedReply).toMatchObject({
        authorId: DELETED_COMMENT_AUTHOR.id,
        content: null,
        likeCount: 0,
        requestFingerprint: null,
        deletedAt: PURGED_AT,
      });
      expect(purgedReply?.clientRequestId).not.toBe(PURGED_REQUEST_ID);
      expect([(await find(IDS.head))?.likeCount, (await find(IDS.head))?.replyCount]).toEqual([
        0, 1,
      ]);
      expect(
        await repositories.likes.findByCommentIdAndUserId(
          TodoCommentId.reconstitute(IDS.likedOnly),
          PURGED,
        ),
      ).toBeNull();
      expect((await find(IDS.untouched, OTHER_TODO_ID + 1))?.content).toBe("댓글 원문");
    });

    it("다른 사람의 좋아요와 답글 수를 곱하지 않고 실제 행을 따로 센다", async () => {
      // Given
      const repositories = await createRepositories();
      await seed(repositories);
      const headId = TodoCommentId.reconstitute(IDS.head);
      for (const userId of [TODO_COMMENT_FIXTURE_FRIEND_ID, TODO_COMMENT_FIXTURE_OWNER_ID]) {
        await repositories.likes.save(
          createTodoCommentLikeFixture({ commentId: IDS.head, userId }),
        );
      }
      await repositories.comments.save(
        createTodoCommentFixture({
          id: "cm1purgeanotherreply00001",
          authorId: TODO_COMMENT_FIXTURE_OWNER_ID,
          parentId: IDS.head,
          replyToCommentId: IDS.head,
        }),
      );
      const plan = await repositories.purge.planPurge(PURGED);

      // When
      await repositories.purge.purge(PURGED, plan, PURGED_AT);

      // Then
      const head = await repositories.comments.findByIdAndTodoId(
        headId,
        TodoId.reconstitute(TODO_ID),
      );
      expect(head?.toPrimitives()).toMatchObject({ likeCount: 2, replyCount: 2 });
    });

    it("이미 지운 글은 계정 정리 뒤에도 원래 삭제 시각을 유지하고 다시 정리할 행이 없다", async () => {
      // Given
      const repositories = await createRepositories();
      const deleted = createTodoCommentFixture({
        id: IDS.purgedReply,
        authorId: PURGED.value,
        content: null,
        deletedAt: TODO_COMMENT_FIXTURE_NOW,
      });
      await repositories.comments.save(deleted);
      const plan = await repositories.purge.planPurge(PURGED);

      // When
      const counts = await repositories.purge.purge(PURGED, plan, PURGED_AT);
      const next = await repositories.purge.planPurge(PURGED);

      // Then
      expect(counts).toEqual([{ todoId: deleted.todoId, commentCount: 0 }]);
      expect(next).toEqual({ affectedTodoIds: [], commentIdsToLock: [] });
      const stored = await repositories.comments.findByIdAndTodoId(deleted.id, deleted.todoId);
      expect(stored?.toPrimitives()).toMatchObject({
        authorId: DELETED_COMMENT_AUTHOR.id,
        deletedAt: TODO_COMMENT_FIXTURE_NOW,
      });
    });

    it("정리할 할 일이 없으면 아무것도 바꾸지 않고 빈 수를 돌려준다", async () => {
      // Given
      const repositories = await createRepositories();

      // When
      const plan = await repositories.purge.planPurge(PURGED);
      const counts = await repositories.purge.purge(PURGED, plan, PURGED_AT);

      // Then
      expect({ plan, counts }).toEqual({
        plan: { affectedTodoIds: [], commentIdsToLock: [] },
        counts: [],
      });
    });
  });
}
