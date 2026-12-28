import { describe, expect, it } from "vitest";

import {
  type NotificationNavigationKind,
  type NotificationNavigationOf,
  notificationBodySchema,
  notificationContentSchema,
  notificationNavigationSchema,
  notificationRoutingSchema,
  notificationTitleSchema,
  pushNotificationDataSchema,
  todoCommentNotificationRoutingSchema,
} from "../src/contracts/notification/v1/index.js";
import { NOTIFICATION_LIMITS } from "../src/vocabulary/index.js";

const COMMENT_ID = "cmt92zn3n000b7voxx9quc2th";
const THREAD_ROOT_ID = "cmt92zn3n000a7voxx9quc2tg";
const FRIEND_ID = "cmfriend00000000000000001";

const SAMPLES: { readonly [Kind in NotificationNavigationKind]: NotificationNavigationOf<Kind> } = {
  NONE: { kind: "NONE" },
  EXTERNAL_URL: { kind: "EXTERNAL_URL", url: "https://aido.kr/notice", presentation: "BROWSER" },
  FEED: { kind: "FEED" },
  FRIEND_FEED: { kind: "FRIEND_FEED", friendId: FRIEND_ID },
  FRIENDS: { kind: "FRIENDS" },
  FRIEND_REQUESTS: { kind: "FRIEND_REQUESTS" },
  TODO: { kind: "TODO", todoId: 42, todoOwnerId: FRIEND_ID, todoDate: "2026-11-03" },
  TODO_COMMENT: {
    kind: "TODO_COMMENT",
    todoId: 42,
    commentId: COMMENT_ID,
    threadCommentId: COMMENT_ID,
    activityKind: "LIKE",
  },
  NUDGE: { kind: "NUDGE", nudgeId: 7 },
  CHEER: { kind: "CHEER", cheerId: 3, friendId: FRIEND_ID },
  WEATHER: { kind: "WEATHER" },
  WEATHER_RESCHEDULE: { kind: "WEATHER_RESCHEDULE", todoIds: [12, 15], reason: "rain" },
  ACHIEVEMENTS: { kind: "ACHIEVEMENTS" },
  REPORTS: { kind: "REPORTS" },
  SUGGESTIONS: { kind: "SUGGESTIONS" },
  INVITE: { kind: "INVITE" },
  SUBSCRIPTION: { kind: "SUBSCRIPTION" },
  NOTIFICATIONS: { kind: "NOTIFICATIONS" },
  NOTIFICATION_SETTINGS: { kind: "NOTIFICATION_SETTINGS" },
  VOICE_NOTE: { kind: "VOICE_NOTE", noteId: "note-1" },
};

describe("notificationNavigationSchema", () => {
  it.each(Object.values(SAMPLES))("[$kind]는 JSON 왕복 뒤에도 같은 값으로 파싱된다", (sample) => {
    // Given
    const wire = JSON.parse(JSON.stringify(sample));

    // When
    const parsed = notificationNavigationSchema.parse(wire);

    // Then
    expect(parsed).toEqual(sample);
  });

  it("모르는 kind와 kind에 없는 필드는 거부한다", () => {
    // When
    const unknownKind = notificationNavigationSchema.safeParse({ kind: "UNKNOWN" });
    const extraField = notificationNavigationSchema.safeParse({ kind: "FEED", todoId: 1 });

    // Then
    expect(unknownKind.success).toBe(false);
    expect(extraField.success).toBe(false);
  });

  it("http(s)가 아닌 외부 주소는 거부한다", () => {
    // Given
    const navigation = {
      kind: "EXTERNAL_URL",
      url: "javascript:alert(1)",
      presentation: "WEBVIEW",
    };

    // When
    const result = notificationNavigationSchema.safeParse(navigation);

    // Then
    expect(result.success).toBe(false);
  });
});

describe("pushNotificationDataSchema.navigation", () => {
  const legacyData = {
    notificationId: 1,
    type: "TODO_SHARED",
    action: { type: "DEEP_LINK" },
    context: { todoId: 42 },
    routing: { commentId: COMMENT_ID, threadRootId: COMMENT_ID, activityKind: "COMMENT" },
  };

  it("navigation이 없는 기존 payload를 그대로 읽는다", () => {
    // When

    const parsed = pushNotificationDataSchema.parse(legacyData);

    // Then
    expect(parsed.navigation).toBeUndefined();
    expect(parsed.routing?.threadRootId).toBe(COMMENT_ID);
  });

  it("모양이 틀린 navigation만 버리고 나머지 기존 필드는 유지한다", () => {
    // Given
    const data = { ...legacyData, navigation: { kind: "TODO", todoId: "42" } };

    // When
    const parsed = pushNotificationDataSchema.parse(data);

    // Then
    expect(parsed.navigation).toBeUndefined();
    expect(parsed.context).toEqual({ todoId: 42 });
  });
});

describe("공유 알림 계약", () => {
  it("제목과 본문 스키마가 공유 최대 길이를 단일 원본으로 사용한다", () => {
    // When
    const maxTitle = notificationTitleSchema.safeParse(
      "t".repeat(NOTIFICATION_LIMITS.MAX_TITLE_LENGTH),
    );
    const tooLongTitle = notificationTitleSchema.safeParse(
      "t".repeat(NOTIFICATION_LIMITS.MAX_TITLE_LENGTH + 1),
    );
    const maxBody = notificationBodySchema.safeParse(
      "한".repeat(NOTIFICATION_LIMITS.MAX_BODY_LENGTH),
    );
    const tooLongContent = notificationContentSchema.safeParse({
      title: "title",
      body: "한".repeat(NOTIFICATION_LIMITS.MAX_BODY_LENGTH + 1),
    });

    // Then
    expect(maxTitle.success).toBe(true);
    expect(tooLongTitle.success).toBe(false);
    expect(maxBody.success).toBe(true);
    expect(tooLongContent.success).toBe(false);
  });

  it("기존 optional routing 계약은 일부 필드 payload를 계속 허용한다", () => {
    // Given
    const legacyRouting = { commentId: COMMENT_ID };

    // When
    const parsedRouting = notificationRoutingSchema.parse(legacyRouting);
    const pushData = pushNotificationDataSchema.safeParse({
      notificationId: 1,
      type: "TODO_SHARED",
      action: { type: "DEEP_LINK" },
      routing: legacyRouting,
    });

    // Then
    expect(parsedRouting).toEqual(legacyRouting);
    expect(pushData.success).toBe(true);
  });

  it("신규 댓글 알림 routing 계약은 세 필드를 모두 요구한다", () => {
    // Given
    const completeRouting = {
      commentId: COMMENT_ID,
      threadRootId: THREAD_ROOT_ID,
      activityKind: "REPLY",
    };

    // When
    const parsedRouting = todoCommentNotificationRoutingSchema.parse(completeRouting);
    const partialRouting = todoCommentNotificationRoutingSchema.safeParse({
      commentId: COMMENT_ID,
      activityKind: "REPLY",
    });

    // Then
    expect(parsedRouting).toEqual(completeRouting);
    expect(partialRouting.success).toBe(false);
  });
});
