import type { SupportedLocale } from "@aido/api/vocabulary";

import {
  createTodoCommentNotificationMessage,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import { type NotificationRecipientLocaleReaderPort } from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

import { TodoCommentId } from "../../domain/todo-comment-id.vo.js";
import { TodoCommentNotificationAdapter } from "./todo-comment-notification.adapter.js";

const translator = await createTestMessageTranslator();

type PublishedNotification = Parameters<PublishNotificationUseCase["execute"]>[0];

/** 실제 발행기를 쓰고 저장 단계만 기록용으로 바꾼다 */
function createRecordingPublisher(published: PublishedNotification[]): PublishNotificationUseCase {
  return new PublishNotificationUseCase({
    sendNotification: {
      execute: async (data) => {
        published.push(data);
        return null;
      },
    },
    attachTodoTargets: { execute: async (items) => [...items] },
  });
}

class RecordingLocaleReader implements NotificationRecipientLocaleReaderPort {
  readonly requestedUserIds: string[] = [];

  async getLocale(user: UserId): Promise<SupportedLocale> {
    const userId = user.value;
    this.requestedUserIds.push(userId);
    return "ko";
  }

  async getLocales(): Promise<() => SupportedLocale> {
    return () => "ko";
  }
}

describe("TodoCommentNotificationAdapter — 배포 앱 알림 이동 호환", () => {
  let adapter: TodoCommentNotificationAdapter;
  let published: PublishedNotification[];
  let recipientLocaleReader: RecordingLocaleReader;

  beforeEach(() => {
    published = [];
    recipientLocaleReader = new RecordingLocaleReader();
    adapter = new TodoCommentNotificationAdapter(
      createRecordingPublisher(published),
      recipientLocaleReader,
      translator,
    );
  });

  it("댓글 알림은 서버 내부 경로 대신 의미 기반 이동 재료만 보내야 한다", async () => {
    // Given
    // 공개 앱이 아는 TODO_SHARED 알림과 최신 앱이 해석할 댓글 문맥
    const input = {
      recipientId: UserId.reconstitute("cmrecip000000000000000001"),
      senderId: UserId.reconstitute("cmsender00000000000000001"),
      senderName: "보낸 사람",
      todoId: TodoId.reconstitute(42),
      todoTitle: "한강 산책",
      commentId: TodoCommentId.reconstitute("cmcomment0000000000000001"),
      threadRootId: TodoCommentId.reconstitute("cmroot000000000000000001"),
      replyTarget: null,
      commentCount: 1,
    };
    const variantContext = {
      campaignKey: TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.TODO_COMMENT_ACTIVITY,
      recipientId: input.recipientId.value,
      occurrenceKey: input.commentId.value,
    };
    const message = createTodoCommentNotificationMessage({
      translator,
      activityKind: "COMMENT",
      commentCount: input.commentCount,
      senderName: input.senderName,
      todoTitle: input.todoTitle,
      locale: "ko",
      variantContext,
    });

    // When
    await adapter.notifyCommentsWritten(input);

    // Then
    // v1.8은 TODO_SHARED 기본 화면으로, 최신 앱은 metadata로 이동할 수 있다
    expect(published).toEqual([
      {
        userId: input.recipientId.value,
        type: "TODO_SHARED",
        title: message.title,
        body: message.body,
        todoId: input.todoId.value,
        action: { type: "DEEP_LINK" },
        metadata: {
          senderId: input.senderId.value,
          commentId: input.commentId.value,
          threadRootId: input.threadRootId.value,
          activityKind: "COMMENT",
        },
        campaignKey: variantContext.campaignKey,
        variantId: message.variantId,
      },
    ]);
  });

  it("좋아요 알림도 기기별로 해석할 수 있는 같은 계약을 사용해야 한다", async () => {
    // Given
    const input = {
      recipientId: UserId.reconstitute("cmrecip000000000000000001"),
      senderId: UserId.reconstitute("cmsender00000000000000001"),
      senderName: null,
      todoId: TodoId.reconstitute(7),
      todoTitle: "한강 산책",
      commentId: TodoCommentId.reconstitute("cmcomment0000000000000001"),
      threadRootId: TodoCommentId.reconstitute("cmroot000000000000000001"),
    };

    // When
    await adapter.notifyCommentLiked(input);

    // Then
    // 공유 알림 레코드에 특정 모바일 route를 고정하지 않는다

    expect(published).toEqual([
      expect.objectContaining({
        action: { type: "DEEP_LINK" },
        metadata: {
          senderId: input.senderId.value,
          commentId: input.commentId.value,
          threadRootId: input.threadRootId.value,
          activityKind: "LIKE",
        },
      }),
    ]);
  });

  it("답글은 REPLY activity로 구분한다", async () => {
    // Given
    const input = {
      recipientId: UserId.reconstitute("cmrecip000000000000000001"),
      senderId: UserId.reconstitute("cmsender00000000000000001"),
      senderName: "보낸 사람",
      todoId: TodoId.reconstitute(42),
      todoTitle: "한강 산책",
      commentId: TodoCommentId.reconstitute("cmcomment0000000000000001"),
      threadRootId: TodoCommentId.reconstitute("cmroot000000000000000001"),
      replyTarget: "COMMENT" as const,
      commentCount: 2,
    };

    // When
    await adapter.notifyCommentsWritten(input);

    // Then
    expect(published).toEqual([
      expect.objectContaining({
        metadata: expect.objectContaining({ activityKind: "REPLY" }),
      }),
    ]);
  });

  it("같은 댓글 이벤트를 재시도하면 같은 variant를 사용한다", async () => {
    // Given
    const input = {
      recipientId: UserId.reconstitute("cmrecip000000000000000001"),
      senderId: UserId.reconstitute("cmsender00000000000000001"),
      senderName: "보낸 사람",
      todoId: TodoId.reconstitute(42),
      todoTitle: "한강 산책",
      commentId: TodoCommentId.reconstitute("cmcomment0000000000000001"),
      threadRootId: TodoCommentId.reconstitute("cmroot000000000000000001"),
      replyTarget: null,
      commentCount: 1,
    };

    // When
    await adapter.notifyCommentsWritten(input);
    await adapter.notifyCommentsWritten(input);

    // Then
    const [first, retried] = published;
    expect(first?.variantId).toBeDefined();
    expect(retried?.variantId).toBe(first?.variantId);
    expect(retried?.title).toBe(first?.title);
    expect(retried?.body).toBe(first?.body);
  });

  it("자기 활동은 알림으로 보내지 않는다", async () => {
    // Given
    const userId = UserId.reconstitute("cmuser0000000000000000001");

    // When
    await adapter.notifyCommentLiked({
      recipientId: userId,
      senderId: userId,
      senderName: "작성자",
      todoId: TodoId.reconstitute(42),
      todoTitle: "한강 산책",
      commentId: TodoCommentId.reconstitute("cmcomment0000000000000001"),
      threadRootId: TodoCommentId.reconstitute("cmroot000000000000000001"),
    });

    // Then
    expect(recipientLocaleReader.requestedUserIds).toEqual([]);
    expect(published).toEqual([]);
  });
});
