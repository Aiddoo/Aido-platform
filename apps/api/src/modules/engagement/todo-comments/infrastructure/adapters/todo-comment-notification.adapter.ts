import { todoCommentNotificationRoutingSchema } from "@aido/api/contracts/notification/v1";
import { NOTIFICATION_ACTION_TYPE } from "@aido/api/vocabulary";
import { Inject, Injectable } from "@nestjs/common";

import {
  createTodoCommentNotificationMessage,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import { NotificationRecipientLocaleReaderPort } from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

import {
  type TodoCommentActivityNotificationInput,
  TodoCommentNotificationPort,
  type TodoCommentWrittenInput,
} from "../../application/ports/todo-comment-notification.port.js";

type TodoCommentNotificationCopyInput = Parameters<typeof createTodoCommentNotificationMessage>[0];
// 문구 입력에서 받는 사람·문맥 칸을 뺀 활동 부분. 종류 목록은 notification 문구가 소유한다
type TodoCommentNotificationActivity = TodoCommentNotificationCopyInput extends infer Input
  ? Input extends unknown
    ? Omit<Input, "senderName" | "todoTitle" | "locale" | "translator" | "variantContext">
    : never
  : never;

@Injectable()
export class TodoCommentNotificationAdapter implements TodoCommentNotificationPort {
  readonly #notificationPublisher: PublishNotificationUseCase;
  readonly #recipientLocaleReader: NotificationRecipientLocaleReaderPort;
  readonly #translator: MessageTranslatorPort;

  constructor(
    notificationPublisher: PublishNotificationUseCase,
    @Inject(NotificationRecipientLocaleReaderPort)
    recipientLocaleReader: NotificationRecipientLocaleReaderPort,
    translator: MessageTranslatorPort,
  ) {
    this.#translator = translator;
    this.#notificationPublisher = notificationPublisher;
    this.#recipientLocaleReader = recipientLocaleReader;
  }

  notifyCommentsWritten(input: TodoCommentWrittenInput): Promise<void> {
    return this.#sendActivityNotification(input, {
      activityKind: input.replyTarget == null ? "COMMENT" : "REPLY",
      commentCount: input.commentCount,
    });
  }

  notifyCommentLiked(input: TodoCommentActivityNotificationInput): Promise<void> {
    return this.#sendActivityNotification(input, { activityKind: "LIKE" });
  }

  /**
   * 알림 타입은 TODO_SHARED 그대로 둔다 — 새 타입을 늘리면 구버전 앱의 목록 파싱이 통째로 깨진다.
   * 무엇에 달렸는지는 문구와 activityKind가 말한다.
   */
  async #sendActivityNotification(
    input: TodoCommentActivityNotificationInput,
    activity: TodoCommentNotificationActivity,
  ): Promise<void> {
    if (input.recipientId.equals(input.senderId)) {
      return;
    }

    const locale = await this.#recipientLocaleReader.getLocale(input.recipientId);
    const variantContext = {
      campaignKey: TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.TODO_COMMENT_ACTIVITY,
      recipientId: input.recipientId.value,
      occurrenceKey:
        activity.activityKind === "LIKE"
          ? `${input.commentId.value}:${input.senderId.value}`
          : input.commentId.value,
    };
    const copy = createTodoCommentNotificationMessage({
      translator: this.#translator,
      ...activity,
      senderName: input.senderName,
      todoTitle: input.todoTitle,
      locale,
      variantContext,
    });
    const routing = todoCommentNotificationRoutingSchema.parse({
      commentId: input.commentId.value,
      threadRootId: input.threadRootId.value,
      activityKind: activity.activityKind,
    });
    await this.#notificationPublisher.execute({
      userId: input.recipientId.value,
      type: "TODO_SHARED",
      title: copy.title,
      body: copy.body,
      todoId: input.todoId.value,
      action: {
        type: NOTIFICATION_ACTION_TYPE.DEEP_LINK,
      },
      metadata: {
        senderId: input.senderId.value,
        ...routing,
      },
      campaignKey: variantContext.campaignKey,
      variantId: copy.variantId,
    });
  }
}
