import { SUPPORTED_LOCALES } from "@aido/api/vocabulary";
import { describe, it, expect } from "vitest";

import { computeEffectiveStreak } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

import {
  eveningReminderMessageOf,
  morningReminderMessageOf,
} from "../../../reminders/application/daily-reminder-notification.mapper.js";
import { SOCIAL_COPY } from "./notification-copy-templates.messages.js";
import {
  createStreakAtRiskNotificationMessage,
  createWeeklyAchievementNotificationMessage,
} from "./scheduler-notification.messages.js";
import { getNotificationFriendFallback } from "./social-notification.messages.js";
import {
  createOnboardingNotificationMessage,
  createVoiceNoteDigestReadyNotificationMessage,
} from "./system-notification.messages.js";

const translator = await createTestMessageTranslator();

const locales = SUPPORTED_LOCALES;
const today = Temporal.PlainDate.from("2026-07-27");
const yesterday = Temporal.PlainDate.from("2026-07-26");
const VARIANT_CONTEXT = {
  campaignKey: "copy_facts_v1",
  recipientId: "user-1",
  occurrenceKey: "2026-07-27",
};
const totalCompletionClaim = /모두|every\s+(?:planned\s+)?to-do|all\s+(?:done|complete)/i;

describe.each(locales)("%s 알림 문구와 실제 정책의 사실 조건", (locale) => {
  it.each(["evening", "standalone"])(
    "%s는 미완료 3개일 때 하나만 완료하면 스트릭 유지라고 약속하지 않는다",
    (kind) => {
      // Given
      const before = computeEffectiveStreak({
        currentStreak: 5,
        lastCompletedDate: yesterday,
        todosCompleted: 0,
        todosTotal: 3,
        today,
      });
      const afterOne = computeEffectiveStreak({
        currentStreak: 5,
        lastCompletedDate: yesterday,
        todosCompleted: 1,
        todosTotal: 3,
        today,
      });

      // When
      const message =
        kind === "evening"
          ? eveningReminderMessageOf(
              { kind: "streakAtRiskNone", streak: before.streak },
              { translator, locale, timeFormat: "TWELVE_HOUR", variantContext: VARIANT_CONTEXT },
            )
          : createStreakAtRiskNotificationMessage({ translator, streak: before.streak, locale });

      // Then
      expect(before.isAtRisk).toBe(true);
      expect(afterOne.isAtRisk).toBe(true);
      expect(afterOne.streak).toBe(5);
      expect(message.body).toMatch(
        locale === "ko" ? /(?:남은 일|오늘 할 일)을 끝내면/ : /what’s left|today’s to-dos/,
      );
    },
  );

  it("249/250 완료가 반올림 100%라도 모든 할 일을 완료했다고 말하지 않는다", () => {
    // Given
    const completedCount = 249;
    const totalCount = 250;

    // When
    const message = createWeeklyAchievementNotificationMessage({
      translator,
      completedCount,
      totalCount,
      hasNewCatBadge: false,
      locale,
    });

    // Then
    expect(completedCount).toBeLessThan(totalCount);
    expect(Math.round((completedCount / totalCount) * 100)).toBe(100);
    expect(message.title).toContain("99%");
    expect(`${message.title} ${message.body}`).not.toMatch(totalCompletionClaim);
  });

  it("실제 250/250 전체 완료에는 모두 완료라는 문구를 허용한다", () => {
    // When
    const message = createWeeklyAchievementNotificationMessage({
      translator,
      completedCount: 250,
      totalCount: 250,
      hasNewCatBadge: false,
      locale,
    });

    // Then
    expect(`${message.title} ${message.body}`).toMatch(totalCompletionClaim);
  });
});

it("실제로 남은 일이 한 개이면 하나 완료 뒤 스트릭이 이어진다", () => {
  // When
  const before = computeEffectiveStreak({
    currentStreak: 5,
    lastCompletedDate: yesterday,
    todosCompleted: 2,
    todosTotal: 3,
    today,
  });
  const afterOne = computeEffectiveStreak({
    currentStreak: 5,
    lastCompletedDate: yesterday,
    todosCompleted: 3,
    todosTotal: 3,
    today,
  });

  // Then
  expect(before.isAtRisk).toBe(true);
  expect(afterOne.isAtRisk).toBe(false);
  expect(afterOne.streak).toBe(6);
});

describe("완료 수와 기간을 실제 입력으로 안내한다", () => {
  it.each(locales)("%s 완료가 0개인 가입 5일차에는 끝낸 수를 말하지 않는다", (locale) => {
    // Given
    const completedCount = 0;

    // When
    const message = createOnboardingNotificationMessage({
      translator,
      day: 5,
      completedCount,
      locale,
    });

    // Then
    expect(`${message.title} ${message.body}`).not.toMatch(/\d|끝냈|done|finished/i);
  });

  it.each(locales)("%s 할 일을 찾지 못한 녹음 정리에는 할 일이 있다고 말하지 않는다", (locale) => {
    // Given
    const hasTodo = false;

    // When
    const message = createVoiceNoteDigestReadyNotificationMessage({ translator, hasTodo, locale });

    // Then
    expect(`${message.title} ${message.body}`).not.toMatch(/할 일|to-do/i);
  });

  it.each([1, 2])("영어 완료/할 일 %d개의 단복수를 구분한다", (count) => {
    // Given
    const expectedNoun = count === 1 ? "1 to-do" : "2 to-dos";
    // When
    const morning = morningReminderMessageOf(
      { kind: "untimed", count, todoTitle: null },
      { translator, locale: "en", timeFormat: "TWELVE_HOUR", variantContext: VARIANT_CONTEXT },
    );
    const onboarding = createOnboardingNotificationMessage({
      translator,
      day: 5,
      completedCount: count,
      locale: "en",
    });
    // Then
    expect(morning.title).toBe(`${expectedNoun} today`);
    expect(onboarding.title).toBe(`${expectedNoun} done so far`);
  });

  it.each([
    ["민재", "민재님과"],
    ["민준", "민준님과"],
    ["친구", "친구와"],
  ])("닉네임 %s에는 님을 붙이고 이름을 모르는 친구에는 붙이지 않는다", (senderName, expected) => {
    // When
    const message = SOCIAL_COPY.FOLLOW_ACCEPTED.render(
      "default",
      { senderName },
      { translator, locale: "ko" },
    );

    // Then
    expect(message?.title).toBe(`${expected} 친구가 됐어요`);
  });

  it("영어는 이름을 모르는 친구를 문장 중간에서 your friend로 부른다", () => {
    // Given
    const friendName = getNotificationFriendFallback("en");
    // When
    const message = SOCIAL_COPY.NUDGE_SUGGEST.render(
      "default",
      { friendName },
      { translator, locale: "en" },
    );
    // Then
    expect(message?.title).toBe("Send your friend a nudge?");
  });
});
