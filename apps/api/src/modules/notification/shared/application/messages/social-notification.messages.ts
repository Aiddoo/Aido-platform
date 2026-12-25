import type { NudgeReplyKind, SupportedLocale, TodoCommentKind } from "@aido/api/vocabulary";

import { notificationCommentCountInvalid } from "../notification-copy.errors.js";
import type {
  NotificationMessage,
  NotificationVariantContext,
} from "./notification-copy-catalog.messages.js";
import { SOCIAL_COPY } from "./notification-copy-templates.messages.js";
import {
  notificationFriendFallback,
  renderNotificationTemplate,
  toNameFact,
} from "./notification-copy.messages.js";

/** 친구 이름이 없을 때에도 사용자 언어에 맞는 중립적인 라벨을 쓴다. */
export function getNotificationFriendFallback(locale: SupportedLocale): string {
  return notificationFriendFallback(locale);
}

interface LocalizedVariantInput {
  readonly locale: SupportedLocale;
  readonly variantContext?: NotificationVariantContext;
}

interface SenderNotificationInput extends LocalizedVariantInput {
  readonly senderName: string;
}

export function createNudgeReplyNotificationMessage(
  input: SenderNotificationInput & {
    readonly todoTitle: string;
    readonly replyKind: NudgeReplyKind;
  },
): NotificationMessage {
  const { locale } = input;
  return renderNotificationTemplate(SOCIAL_COPY.NUDGE_REPLIED, {
    facts: {
      senderName: toNameFact(input.senderName, locale),
      todoTitle: input.todoTitle,
      replyKind: input.replyKind,
    },
    locale,
    variantContext: input.variantContext,
    templateKey: "nudge.reply",
  });
}

export function createNudgeThanksNotificationMessage(
  input: SenderNotificationInput & {
    readonly todoTitle: string;
  },
): NotificationMessage {
  const { locale } = input;
  return renderNotificationTemplate(SOCIAL_COPY.NUDGE_THANKED, {
    facts: { senderName: toNameFact(input.senderName, locale), todoTitle: input.todoTitle },
    locale,
    variantContext: input.variantContext,
    templateKey: "nudge.thanks",
  });
}

export interface FollowRequestNotificationInput extends SenderNotificationInput {}
export interface FollowAcceptedNotificationInput extends SenderNotificationInput {}

export interface NudgeReceivedNotificationInput extends SenderNotificationInput {
  readonly todoTitle?: string;
  /** 사용자가 작성한 원문. 템플릿 문법으로 다시 해석하지 않는다. */
  readonly message?: string;
}

export interface TodoCreationNudgeNotificationInput extends SenderNotificationInput {
  /** 사용자가 작성한 원문. 템플릿 문법으로 다시 해석하지 않는다. */
  readonly message?: string;
}

export interface CheerReceivedNotificationInput extends SenderNotificationInput {
  /** 사용자가 작성한 원문. 템플릿 문법으로 다시 해석하지 않는다. */
  readonly message?: string;
}

export interface FriendCompletedNotificationInput extends LocalizedVariantInput {
  readonly friendName: string;
}

interface TodoCommentNotificationBase extends LocalizedVariantInput {
  readonly senderName: string | null;
  /** 받는 사람이 볼 수 있는 할 일의 제목. 볼 수 없으면 null이고 제목 없는 본문을 쓴다 */
  readonly todoTitle: string | null;
}

export type TodoCommentNotificationCopyInput =
  | (TodoCommentNotificationBase & {
      readonly activityKind: TodoCommentKind;
      readonly commentCount: number;
    })
  | (TodoCommentNotificationBase & {
      readonly activityKind: "LIKE";
      readonly commentCount?: never;
    });

export function createFollowRequestNotificationMessage({
  senderName,
  locale,
  variantContext,
}: FollowRequestNotificationInput): NotificationMessage {
  const senderNameFact = toNameFact(senderName, locale);
  // 빈 이름·대체 이름(친구)은 "친구가 친구 요청을…"처럼 겹쳐 이름 없는 문구를 쓰고 무작위 arm과 나눠 집계한다
  if (senderNameFact == null) {
    return renderNotificationTemplate(SOCIAL_COPY.FOLLOW_NEW_UNNAMED, {
      locale,
      variantContext,
      templateKey: "follow.request.unnamed",
      facts: {},
    });
  }
  return renderNotificationTemplate(SOCIAL_COPY.FOLLOW_NEW, {
    locale,
    variantContext,
    templateKey: "follow.request",
    facts: { senderName: senderNameFact },
  });
}

export function createFollowAcceptedNotificationMessage({
  senderName,
  locale,
  variantContext,
}: FollowAcceptedNotificationInput): NotificationMessage {
  const senderNameFact = toNameFact(senderName, locale);
  // 빈 이름·대체 이름(친구)은 "친구가 친구 요청을 수락했어요"처럼 겹쳐 이름 없는 문구를 쓰고 무작위 arm과 나눠 집계한다
  if (senderNameFact == null) {
    return renderNotificationTemplate(SOCIAL_COPY.FOLLOW_ACCEPTED_UNNAMED, {
      locale,
      variantContext,
      templateKey: "follow.accepted.unnamed",
      facts: {},
    });
  }
  return renderNotificationTemplate(SOCIAL_COPY.FOLLOW_ACCEPTED, {
    locale,
    variantContext,
    templateKey: "follow.accepted",
    facts: { senderName: senderNameFact },
  });
}

export interface InviteJoinedNotificationInput extends LocalizedVariantInput {
  readonly inviteeName: string;
}

export function createInviteJoinedNotificationMessage({
  inviteeName,
  locale,
  variantContext,
}: InviteJoinedNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.INVITE_JOINED, {
    facts: { inviteeName: toNameFact(inviteeName, locale) },
    locale,
    variantContext,
    templateKey: "invite.joined",
  });
}

export interface InviteProgressNotificationInput extends LocalizedVariantInput {
  readonly inviteeName: string;
}

export function createInviteProgressNotificationMessage({
  inviteeName,
  locale,
  variantContext,
}: InviteProgressNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.INVITE_PROGRESS, {
    facts: { inviteeName: toNameFact(inviteeName, locale) },
    locale,
    variantContext,
    templateKey: "invite.progress",
  });
}

export interface InviteQualifyReminderNotificationInput extends LocalizedVariantInput {
  readonly inviterName: string;
}

export function createInviteQualifyReminderNotificationMessage({
  inviterName,
  locale,
  variantContext,
}: InviteQualifyReminderNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.INVITE_QUALIFY_REMINDER, {
    facts: { inviterName: toNameFact(inviterName, locale) },
    locale,
    variantContext,
    templateKey: "invite.qualify-reminder",
  });
}

export interface InviteRewardedNotificationInput extends LocalizedVariantInput {
  readonly premiumDays: number;
  readonly friendSlots: number;
}

export function createInviteRewardedNotificationMessage({
  premiumDays,
  friendSlots,
  locale,
  variantContext,
}: InviteRewardedNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.INVITE_REWARDED, {
    facts: { premiumDays, friendSlots },
    locale,
    variantContext,
    templateKey: "invite.rewarded",
  });
}

export function createNudgeReceivedNotificationMessage({
  senderName,
  todoTitle,
  message,
  locale,
  variantContext,
}: NudgeReceivedNotificationInput): NotificationMessage {
  const facts = { senderName: toNameFact(senderName, locale), todoTitle: todoTitle || null };

  if (message) {
    return renderNotificationTemplate(SOCIAL_COPY.NUDGE_RECEIVED_WITH_MESSAGE, {
      facts: { ...facts, message },
      locale,
      variantContext,
      templateKey: "nudge.message",
    });
  }

  return renderNotificationTemplate(SOCIAL_COPY.NUDGE_RECEIVED, {
    facts,
    locale,
    variantContext,
    templateKey: "nudge.standard",
  });
}

export function createTodoCreationNudgeNotificationMessage({
  senderName,
  message,
  locale,
  variantContext,
}: TodoCreationNudgeNotificationInput): NotificationMessage {
  if (message) {
    return renderNotificationTemplate(SOCIAL_COPY.REMIND_NUDGE_RECEIVED_WITH_MESSAGE, {
      facts: { senderName: toNameFact(senderName, locale), message },
      locale,
      variantContext,
      templateKey: "nudge.todo_creation_message",
    });
  }

  return renderNotificationTemplate(SOCIAL_COPY.REMIND_NUDGE_RECEIVED, {
    facts: { senderName: toNameFact(senderName, locale) },
    locale,
    variantContext,
    templateKey: "nudge.todo_creation",
  });
}

export function createCheerReceivedNotificationMessage({
  senderName,
  message,
  locale,
  variantContext,
}: CheerReceivedNotificationInput): NotificationMessage {
  if (message) {
    return renderNotificationTemplate(SOCIAL_COPY.CHEER_RECEIVED, {
      facts: { senderName: toNameFact(senderName, locale), message },
      locale,
      variantContext,
      templateKey: "cheer.message",
    });
  }

  return renderNotificationTemplate(SOCIAL_COPY.CHEER_RECEIVED_NO_MESSAGE, {
    facts: { senderName: toNameFact(senderName, locale) },
    locale,
    variantContext,
    templateKey: "cheer.standard",
  });
}

export function createFriendCompletedNotificationMessage({
  friendName,
  locale,
  variantContext,
}: FriendCompletedNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.FRIEND_COMPLETED, {
    facts: { friendName: toNameFact(friendName, locale) },
    locale,
    variantContext,
    templateKey: "friend_completed",
  });
}

export function createTodoCommentNotificationMessage(
  input: TodoCommentNotificationCopyInput,
): NotificationMessage {
  const { locale } = input;
  const options = { locale, variantContext: input.variantContext };
  const facts = {
    senderName: toNameFact(input.senderName?.trim() ?? null, locale),
    todoTitle: input.todoTitle,
  };

  if (input.activityKind === "LIKE") {
    return renderNotificationTemplate(SOCIAL_COPY.TODO_COMMENT_LIKE, {
      ...options,
      facts,
      templateKey: "todo_comment.like",
    });
  }
  const { activityKind, commentCount } = input;
  if (!Number.isSafeInteger(commentCount) || commentCount < 1) {
    throw notificationCommentCountInvalid();
  }

  if (commentCount > 1) {
    const chainFacts = { ...facts, count: commentCount };
    return activityKind === "COMMENT"
      ? renderNotificationTemplate(SOCIAL_COPY.TODO_COMMENT_CHAIN, {
          ...options,
          facts: chainFacts,
          templateKey: "todo_comment.comment_chain",
        })
      : renderNotificationTemplate(SOCIAL_COPY.TODO_COMMENT_REPLY_CHAIN, {
          ...options,
          facts: chainFacts,
          templateKey: "todo_comment.reply_chain",
        });
  }
  return activityKind === "COMMENT"
    ? renderNotificationTemplate(SOCIAL_COPY.TODO_COMMENT, {
        ...options,
        facts,
        templateKey: "todo_comment.comment",
      })
    : renderNotificationTemplate(SOCIAL_COPY.TODO_COMMENT_REPLY, {
        ...options,
        facts,
        templateKey: "todo_comment.reply",
      });
}
