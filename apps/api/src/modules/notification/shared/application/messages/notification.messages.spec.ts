import { SUPPORTED_LOCALES } from "@aido/api/vocabulary";

import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

import { createNotificationLabelPreview } from "./notification-copy.messages.js";
import {
  createLunchNudgeNotificationMessage,
  createTodoReminderNotificationMessage,
  createWeeklyAchievementNotificationMessage,
} from "./scheduler-notification.messages.js";
import {
  createFollowAcceptedNotificationMessage,
  createFollowRequestNotificationMessage,
  createInviteJoinedNotificationMessage,
  createInviteProgressNotificationMessage,
  createInviteQualifyReminderNotificationMessage,
  createInviteRewardedNotificationMessage,
  createNudgeReceivedNotificationMessage,
  createTodoCommentNotificationMessage,
  getNotificationFriendFallback,
} from "./social-notification.messages.js";
import {
  createBillingIssueNotificationMessage,
  createOnboardingNotificationMessage,
} from "./system-notification.messages.js";

const translator = await createTestMessageTranslator();

const VARIANT_CONTEXT = {
  campaignKey: "copy_test_v1",
  recipientId: "user-1",
  occurrenceKey: "2026-08-28",
};

const FOLLOW_FACTORIES = [
  ["친구 요청", createFollowRequestNotificationMessage, "follow.request"],
  ["친구 수락", createFollowAcceptedNotificationMessage, "follow.accepted"],
] as const;

const COMMENT_ACTIVITY_CASES = [
  ["COMMENT", { activityKind: "COMMENT", commentCount: 1 }, "댓글"],
  ["COMMENT", { activityKind: "COMMENT", commentCount: 3 }, "3"],
  ["REPLY", { activityKind: "REPLY", commentCount: 1 }, "답글"],
  ["REPLY", { activityKind: "REPLY", commentCount: 3 }, "3"],
] as const;

const ONBOARDING_CASES = [
  ["onboarding.day_1", { day: 1, hasTodo: false }],
  ["onboarding.day_1_has_todo", { day: 1, hasTodo: true }],
  ["onboarding.day_2", { day: 2 }],
  ["onboarding.day_3", { day: 3 }],
  ["onboarding.day_7", { day: 7, completedCount: 4 }],
] as const;

function graphemeCount(value: string): number {
  return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value))
    .length;
}

describe("알림 문구 생성", () => {
  describe("createNotificationLabelPreview", () => {
    it("한국어는 말줄임표를 포함해 최대 24 grapheme으로 줄인다", () => {
      // When
      const preview = createNotificationLabelPreview({ label: "가".repeat(30), locale: "ko" });

      // Then
      const graphemes = Array.from(
        new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(preview),
      );
      expect(graphemes).toHaveLength(24);
      expect(preview).toBe(`${"가".repeat(23)}…`);
    });

    it("영어는 말줄임표를 포함해 최대 16 grapheme으로 줄인다", () => {
      // When
      const preview = createNotificationLabelPreview({
        label: "Write the quarterly report",
        locale: "en",
      });

      // Then
      expect(graphemeCount(preview)).toBe(16);
      expect(preview).toBe("Write the quart…");
    });

    it("결합 emoji sequence를 중간에서 자르지 않는다", () => {
      // Given
      const family = "👨‍👩‍👧‍👦";

      // When
      const preview = createNotificationLabelPreview({ label: family.repeat(25), locale: "ko" });

      // Then
      // 글자 수(24)보다 코드 단위 한도(120)가 먼저 찬다
      expect(preview).toBe(`${family.repeat(10)}…`);
    });
  });

  it("같은 variant context는 재시도에도 같은 결과를 만든다", () => {
    // When
    const first = createLunchNudgeNotificationMessage({
      translator,
      locale: "ko",
      variantContext: VARIANT_CONTEXT,
    });
    const retry = createLunchNudgeNotificationMessage({
      translator,
      locale: "ko",
      variantContext: VARIANT_CONTEXT,
    });

    // Then
    expect(retry).toEqual(first);
    expect(first.variantId).toMatch(/^copy_test_v1\.v[12]$/);
  });

  it.each([
    ["ko", "긴할일".repeat(60), 25],
    ["en", "T".repeat(200), 45],
  ] as const)(
    "%s 할 일 알림은 긴 이름을 제목 길이까지만 보인다",
    (locale, todoTitle, titleBudget) => {
      // When
      const message = createTodoReminderNotificationMessage({
        translator,
        locale,
        todoTitle,
        stage: "60min",
      });

      // Then
      expect(graphemeCount(message.title)).toBe(titleBudget);
      expect(message.title.endsWith("…")).toBe(true);
    },
  );

  it("이름이 공백뿐인 할 일도 제목이 빈 알림이 되지 않는다", () => {
    // When
    const message = createTodoReminderNotificationMessage({
      translator,
      locale: "ko",
      todoTitle: "  ",
      stage: "60min",
    });

    // Then
    expect(message.title).toBe("할 일");
  });

  it("nudge의 todo 제목도 동일한 preview 경계를 통과한다", () => {
    // Given
    const todoTitle = "🏃‍♀️".repeat(40);

    // When
    const message = createNudgeReceivedNotificationMessage({
      translator,
      locale: "ko",
      senderName: "민재",
      todoTitle,
    });

    // Then
    expect(message.title).not.toContain(todoTitle);
    expect(message.body).toContain(
      createNotificationLabelPreview({ label: todoTitle, locale: "ko" }),
    );
  });

  it("사용자 작성 메시지를 placeholder로 재해석하거나 자르지 않는다", () => {
    // Given
    const userMessage = "{senderName:이/가} 그대로 {count}";

    // When
    const message = createNudgeReceivedNotificationMessage({
      translator,
      locale: "ko",
      senderName: "민재",
      message: userMessage,
    });

    // Then
    expect(message.body).toBe(userMessage);
  });

  it("공유 schema 최대 입력을 렌더링한다", () => {
    // When
    const message = createNudgeReceivedNotificationMessage({
      translator,
      locale: "ko",
      senderName: "가".repeat(20),
      todoTitle: "나".repeat(200),
      message: "다".repeat(200),
    });

    // Then
    expect(message.title.length).toBeLessThanOrEqual(200);
    expect(message.body.length).toBeLessThanOrEqual(500);
    expect(message.body).toContain("다".repeat(200));
  });

  it("공유 schema를 넘는 동적 본문은 경계에서 거부한다", () => {
    // When
    const create = () =>
      createNudgeReceivedNotificationMessage({
        translator,
        locale: "ko",
        senderName: "민재",
        message: "가".repeat(501),
      });

    // Then
    expect(create).toThrow();
  });

  it.each(COMMENT_ACTIVITY_CASES)(
    "%s activity를 의미에 맞게 렌더링한다 (%o)",
    (_label, activity, text) => {
      // When
      const message = createTodoCommentNotificationMessage({
        translator,
        locale: "ko",
        ...activity,
        senderName: "민재",
        todoTitle: "한강 산책",
      });

      // Then
      expect(message.title).toContain(text);
      expect(message.body).toBe("‘한강 산책’");
    },
  );

  it.each([
    { inviteeName: "매튜", expected: "매튜님이 초대를 받고 친구가 됐어요" },
    { inviteeName: "존", expected: "존님이 초대를 받고 친구가 됐어요" },
  ])(
    "초대 수락 알림은 앱처럼 이름에 님을 붙여 해요체로 알린다 ($inviteeName)",
    ({ inviteeName, expected }) => {
      // Given
      const input = {
        translator,
        inviteeName,
        locale: "ko" as const,
        variantContext: VARIANT_CONTEXT,
      };

      // When
      const message = createInviteJoinedNotificationMessage(input);

      // Then
      expect(message).toMatchObject({ title: expected, body: "환영 인사로 콕 찔러볼까요?" });
    },
  );

  it.each([
    {
      inviteeName: "매튜",
      ko: "매튜님이 첫날 할 일을 끝냈어요",
      en: "매튜 finished their first day",
    },
    { inviteeName: "존", ko: "존님이 첫날 할 일을 끝냈어요", en: "존 finished their first day" },
    {
      inviteeName: "Mina",
      ko: "Mina님이 첫날 할 일을 끝냈어요",
      en: "Mina finished their first day",
    },
  ])(
    "초대한 친구의 첫날 알림은 이름에 님과 조사를 붙이고 남은 하루를 알린다 ($inviteeName)",
    ({ inviteeName, ko, en }) => {
      // Given
      const input = { translator, inviteeName, variantContext: VARIANT_CONTEXT };

      // When
      const korean = createInviteProgressNotificationMessage({ ...input, locale: "ko" });
      const english = createInviteProgressNotificationMessage({ ...input, locale: "en" });

      // Then
      expect(korean).toMatchObject({ title: ko, body: "하루만 더 하면 발자국이 찍혀요" });
      expect(english).toMatchObject({
        title: en,
        body: "One more day and you’ll get a paw print",
      });
    },
  );

  it("사용 시작 알림은 발자국을 받는 쪽이 초대한 사람이라고 알린다", () => {
    // Given
    const input = { translator, inviterName: "매튜", variantContext: VARIANT_CONTEXT };

    // When
    const korean = createInviteQualifyReminderNotificationMessage({ ...input, locale: "ko" });
    const english = createInviteQualifyReminderNotificationMessage({ ...input, locale: "en" });

    // Then
    expect(korean).toMatchObject({
      title: "하루만 더 하면 발자국이 찍혀요",
      body: "오늘 할 일을 끝내면 매튜님이 받아요",
    });
    expect(english).toMatchObject({
      title: "One more day to a paw print",
      body: "Finish a to-do today and 매튜 gets it",
    });
  });

  it.each([
    {
      rewards: { premiumDays: 7, friendSlots: 1 },
      ko: "프리미엄 7일을 받았고, 친구도 1명 더 추가할 수 있어요",
      en: "You got 7 days of Premium and can add 1 more friend",
    },
    {
      rewards: { premiumDays: 2, friendSlots: 1 },
      ko: "프리미엄 2일을 받았고, 친구도 1명 더 추가할 수 있어요",
      en: "You got 2 days of Premium and can add 1 more friend",
    },
    {
      rewards: { premiumDays: 0, friendSlots: 2 },
      ko: "이제 친구를 2명 더 추가할 수 있어요",
      en: "You can now add 2 more friends",
    },
    {
      rewards: { premiumDays: 1, friendSlots: 0 },
      ko: "프리미엄 1일을 받았어요",
      en: "You got 1 day of Premium",
    },
  ])("발자국 알림은 받은 보상을 모두 적고 영어는 복수형을 맞춘다 ($ko)", ({ rewards, ko, en }) => {
    // Given
    const input = { translator, ...rewards, variantContext: VARIANT_CONTEXT };

    // When
    const korean = createInviteRewardedNotificationMessage({ ...input, locale: "ko" });
    const english = createInviteRewardedNotificationMessage({ ...input, locale: "en" });

    // Then
    expect(korean).toMatchObject({ title: "발자국이 찍혔어요", body: ko });
    expect(english).toMatchObject({ title: "You got a paw print", body: en });
  });

  it("댓글 좋아요는 개수를 받지 않고 actor를 먼저 알린다", () => {
    // When
    const message = createTodoCommentNotificationMessage({
      translator,
      activityKind: "LIKE",
      senderName: "John 🐈",
      todoTitle: null,
      locale: "ko",
    });

    // Then
    expect(message.title).toContain("John 🐈");
    expect(message.title).toContain("댓글");
  });

  it("댓글 개수는 양의 정수만 허용한다", () => {
    // When
    const create = () =>
      createTodoCommentNotificationMessage({
        translator,
        locale: "ko",
        activityKind: "COMMENT",
        senderName: "민재",
        todoTitle: null,
        commentCount: 0,
      });

    // Then
    expect(create).toThrow(RangeError);
  });

  it("댓글 factory 계약에는 댓글 원문 필드가 없다", () => {
    // When
    type Input = Parameters<typeof createTodoCommentNotificationMessage>[0];

    // Then
    expectTypeOf<Input>().not.toHaveProperty("commentContent");
  });

  it("결제 안내는 장난스러운 표현 없이 명확하다", () => {
    // Given
    const expected = {
      title: "결제 정보 확인이 필요해요",
      body: "구독을 이어가려면 결제 수단을 확인해주세요",
      variantId: "default",
      copyKey: "system.BILLING_ISSUE.default",
      copyFacts: {},
    };

    // When
    const message = createBillingIssueNotificationMessage({ translator, locale: "ko" });

    // Then
    expect(message).toEqual(expected);
  });

  it.each(ONBOARDING_CASES)("%s 온보딩 알림을 지원한다", (templateKey, input) => {
    // When
    const message = createOnboardingNotificationMessage({
      translator,
      locale: "ko",
      ...input,
      variantContext: VARIANT_CONTEXT,
    });

    // Then
    expect(message.variantId).toBe(`copy_test_v1.${templateKey}.default`);
  });

  it("완료율에 맞는 주간 성취 copy를 선택한다", () => {
    // When
    const allCompleted = createWeeklyAchievementNotificationMessage({
      translator,
      locale: "ko",
      completedCount: 10,
      totalCount: 10,
      hasNewCatBadge: false,
    });
    const mostCompleted = createWeeklyAchievementNotificationMessage({
      translator,
      locale: "ko",
      completedCount: 9,
      totalCount: 10,
      hasNewCatBadge: false,
    });

    // Then
    expect(allCompleted.title).toContain("모두");
    expect(mostCompleted.title).toContain("90%");
  });

  describe.each(FOLLOW_FACTORIES)("%s 이름 없는 문구", (_label, create, templateKey) => {
    it.each(["", "   "])("빈 이름 %j는 이름 없는 문구를 따로 집계한다", (senderName) => {
      // When
      const message = create({
        translator,
        senderName,
        locale: "ko",
        variantContext: VARIANT_CONTEXT,
      });

      // Then
      expect(message.copyKey).toMatch(/_UNNAMED\.default$/);
      expect(message.variantId).toBe(`copy_test_v1.${templateKey}.unnamed.default`);
    });

    it.each(SUPPORTED_LOCALES)("%s 대체 이름과 같은 이름은 이름 없는 문구를 쓴다", (locale) => {
      // Given
      const senderName = getNotificationFriendFallback(locale);

      // When
      const message = create({ translator, senderName, locale, variantContext: VARIANT_CONTEXT });

      // Then
      expect(message.copyKey).toMatch(/_UNNAMED\.default$/);
      expect(message.variantId).toBe(`copy_test_v1.${templateKey}.unnamed.default`);
    });

    it("프로필 이름이 없어 Aido ID로 부르면 이름 있는 문구를 쓴다", () => {
      // Given
      const userTag = "AIDO1234";

      // When
      const message = create({
        translator,
        senderName: userTag,
        locale: "ko",
        variantContext: VARIANT_CONTEXT,
      });

      // Then
      expect(message.copyFacts).toEqual({ senderName: userTag });
      expect(message.variantId).toBe(`copy_test_v1.${templateKey}.default`);
    });
  });
});
