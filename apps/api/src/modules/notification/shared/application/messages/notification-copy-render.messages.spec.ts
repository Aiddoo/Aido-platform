import {
  NUDGE_REPLY_KINDS,
  SUBSCRIPTION_PLAN_TYPES,
  SUPPORTED_LOCALES,
  type SupportedLocale,
  type TimeFormat,
  WEATHER_CONDITIONS,
  type WeatherCondition,
} from "@aido/api/vocabulary";

import type { WeatherBriefingDay } from "#api/modules/weather/weather-reports/weather-weather-reports.public";
import { toIsoString } from "#api/shared/domain/time/instant";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

import {
  eveningReminderMessageOf,
  morningReminderMessageOf,
} from "../../../reminders/application/daily-reminder-notification.mapper.js";
import type {
  EveningReminderBriefing,
  MorningReminderBriefing,
} from "../../../reminders/domain/daily-reminder.domain-service.js";
import { NOTIFICATION_MILESTONES } from "../../domain/notification-milestone.constants.js";
import type {
  NotificationMessage,
  NotificationVariantContext,
} from "./notification-copy-catalog.messages.js";
import { formatWeatherNotificationTime } from "./notification-copy-format.messages.js";
import { renderNotificationCopy } from "./notification-copy-render.messages.js";
import { createRetentionNotificationMessage } from "./retention-notification.messages.js";
import {
  createLunchNudgeNotificationMessage,
  createNudgeSuggestionNotificationMessage,
  createSocialDigestNotificationMessage,
  createStreakAtRiskNotificationMessage,
  createTodoReminderNotificationMessage,
  createTodoReminderSnoozedNotificationMessage,
  createTodoSeriesPausedNotificationMessage,
  createWeeklyAchievementNotificationMessage,
} from "./scheduler-notification.messages.js";
import {
  createCheerReceivedNotificationMessage,
  createFollowAcceptedNotificationMessage,
  createFollowRequestNotificationMessage,
  createFriendCompletedNotificationMessage,
  createInviteJoinedNotificationMessage,
  createInviteProgressNotificationMessage,
  createInviteQualifyReminderNotificationMessage,
  createInviteRewardedNotificationMessage,
  createNudgeReceivedNotificationMessage,
  createNudgeReplyNotificationMessage,
  createNudgeThanksNotificationMessage,
  createTodoCommentNotificationMessage,
  createTodoCreationNudgeNotificationMessage,
  getNotificationFriendFallback,
} from "./social-notification.messages.js";
import {
  createAiSuggestionNotificationMessage,
  createBillingIssueNotificationMessage,
  createMarketingConsentReconfirmNotificationMessage,
  createMilestoneNotificationMessage,
  createMonthlyReportNotificationMessage,
  createOnboardingNotificationMessage,
  createPremiumGrantEndingNotificationMessage,
  createPremiumRenewalUpcomingNotificationMessage,
  createPremiumTrialEndingNotificationMessage,
  createVoiceNoteDigestReadyNotificationMessage,
  createWeeklyReportNotificationMessage,
  createWinbackNotificationMessage,
} from "./system-notification.messages.js";
import {
  createWeatherEveningFallbackNotificationMessage,
  createWeatherEveningNotificationMessage,
  createWeatherMorningFallbackNotificationMessage,
  createWeatherMorningNotificationMessage,
} from "./weather-notification.messages.js";

const translator = await createTestMessageTranslator();

/** 한 알림을 같은 입력·variant seed로 만든다. 이름을 모를 때는 그 언어의 대체 이름을 쓴다. */
type CopyCase = readonly [
  name: string,
  create: (
    locale: SupportedLocale,
    variantContext: NotificationVariantContext,
  ) => NotificationMessage,
];

const LOCALES = SUPPORTED_LOCALES;
const SEED_COUNT = 200;
const TIMEZONE = "Asia/Seoul";

// 받침 있는 이름·없는 이름·영문·emoji·대체 이름·잠금 화면 미리보기를 넘는 긴 이름·자리표시자 문법
const NAMES: readonly (readonly [label: string, name: (locale: SupportedLocale) => string])[] = [
  ["받침 없음", () => "민재"],
  ["받침 있음", () => "민준"],
  ["영문", () => "Mina"],
  ["emoji", () => "John 🐈"],
  ["대체 이름", (locale) => getNotificationFriendFallback(locale)],
  ["긴 이름", () => "가나다라마바사아자차카타파하".repeat(2)],
  ["자리표시자 문법", () => "{senderName} {{x}}"],
];

const TODO_TITLES: readonly (readonly [label: string, title: string])[] = [
  ["짧은 제목", "한강 산책"],
  ["긴 한국어 제목", "긴할일".repeat(10)],
  ["긴 영어 제목", "Write the quarterly report"],
  ["emoji 제목", "🏃‍♀️".repeat(30)],
  ["자리표시자 문법", "{todoTitle} {{x}}"],
];

const USER_MESSAGE = "{senderName:이/가} 그대로 {count} {{x}}";

const COUNTS = [1, 2, 999] as const;

/** 서울 15:00 */
const AFTERNOON = Temporal.Instant.from("2026-07-16T06:00:00.000Z");
/** 서울 15:30 */
const HALF_PAST = Temporal.Instant.from("2026-07-16T06:30:00.000Z");

function weatherDay(
  condition: WeatherCondition,
  overrides: Partial<WeatherBriefingDay> = {},
): WeatherBriefingDay {
  return {
    date: Temporal.PlainDate.from("2026-07-16"),
    condition,
    temperatureMin: -3.4,
    temperatureMax: 28.6,
    precipitationChance: 30,
    precipitationType: "RAIN",
    ...overrides,
  };
}

function formatTimeFor(locale: SupportedLocale) {
  return (instant: Date) =>
    formatWeatherNotificationTime(instant, {
      locale,
      timezone: TIMEZONE,
      timeFormat: "TWELVE_HOUR",
    });
}

const DENTIST = { title: "치과", localTime: "09:30" };

const MORNING_BRIEFINGS: readonly (readonly [
  label: string,
  briefing: MorningReminderBriefing,
  timeFormat?: TimeFormat,
])[] = [
  ["쉼 안내", { kind: "pausing" }],
  ["첫 일정", { kind: "timed", count: 3, todo: DENTIST }],
  ["첫 일정 · 24시간", { kind: "timed", count: 3, todo: DENTIST }, "TWENTY_FOUR_HOUR"],
  ["시각 없음", { kind: "untimed", count: 2, todoTitle: "빨래" }],
  ["시각 없음 · 제목 없음", { kind: "untimed", count: 1, todoTitle: null }],
  ["하나뿐", { kind: "single", todoTitle: "빨래", localTime: null }],
  ["하나뿐 · 시각 있음", { kind: "single", todoTitle: "치과", localTime: "15:00" }],
  ["어제 남은 일 1개", { kind: "leftover", count: 1 }],
  ["어제 남은 일 2개", { kind: "leftover", count: 2 }],
  ["비었음", { kind: "empty" }],
];

const EVENING_BRIEFINGS: readonly (readonly [
  label: string,
  briefing: EveningReminderBriefing,
  timeFormat?: TimeFormat,
])[] = [
  ["연속 7일", { kind: "streakWeek" }],
  ["연속 14일", { kind: "streakTwoWeeks" }],
  ["연속 60일", { kind: "streakMonth", streak: 60 }],
  ["연속 3일", { kind: "streak", streak: 3 }],
  ["내일 첫 일정", { kind: "tomorrowTimed", todo: DENTIST }],
  ["내일 첫 일정 · 24시간", { kind: "tomorrowTimed", todo: DENTIST }, "TWENTY_FOUR_HOUR"],
  ["내일 할 일 1개", { kind: "tomorrowTodos", count: 1 }],
  ["내일 할 일 2개", { kind: "tomorrowTodos", count: 2 }],
  ["내일 비었음 · 오늘 1개", { kind: "tomorrowEmpty", completedCount: 1 }],
  ["내일 비었음 · 오늘 3개", { kind: "tomorrowEmpty", completedCount: 3 }],
  ["연속 위험 · 일부 남음", { kind: "streakAtRiskPartial", streak: 4, remaining: 1 }],
  ["연속 위험 · 하나도 안 함", { kind: "streakAtRiskNone", streak: 4 }],
  ["하나 남음", { kind: "oneLeft", todoTitle: "빨래" }],
  ["일부 남음", { kind: "partial", completedCount: 2, remaining: 1 }],
  ["하나도 안 함 1개", { kind: "none", remaining: 1 }],
  ["하나도 안 함 3개", { kind: "none", remaining: 3 }],
];

const SCHEDULER_CASES: readonly CopyCase[] = [
  ...TODO_TITLES.flatMap(([label, todoTitle]) =>
    (["60min", "10min", "30min"] as const).map((stage): CopyCase => [
      `할 일 리마인더 ${stage} · ${label}`,
      (locale, variantContext) =>
        createTodoReminderNotificationMessage({
          translator,
          todoTitle,
          stage,
          locale,
          variantContext,
        }),
    ]),
  ),
  [
    "반복 할 일 멈춤",
    (locale, variantContext) =>
      createTodoSeriesPausedNotificationMessage({ translator, locale, variantContext }),
  ],
  ...(
    [
      ["before-start", { kind: "soon" }],
      ["started", { kind: "unspecified" }],
    ] as const
  ).map(([label, timing]): CopyCase => [
    `다시 알림 ${label}`,
    (locale, variantContext) =>
      createTodoReminderSnoozedNotificationMessage({
        translator,
        todoTitle: "한강 산책",
        timing,
        locale,
        variantContext,
      }),
  ]),
  ...MORNING_BRIEFINGS.map(([label, briefing, timeFormat = "TWELVE_HOUR"]): CopyCase => [
    `아침 리마인더 ${label}`,
    (locale, variantContext) =>
      morningReminderMessageOf(briefing, { translator, locale, timeFormat, variantContext }),
  ]),
  ...EVENING_BRIEFINGS.map(([label, briefing, timeFormat = "TWELVE_HOUR"]): CopyCase => [
    `저녁 리마인더 ${label}`,
    (locale, variantContext) =>
      eveningReminderMessageOf(briefing, { translator, locale, timeFormat, variantContext }),
  ]),
  [
    "점심 콕",
    (locale, variantContext) =>
      createLunchNudgeNotificationMessage({ translator, locale, variantContext }),
  ],
  ...[1, 5, 999].map((streak): CopyCase => [
    `연속 기록 위험 ${streak}일`,
    (locale, variantContext) =>
      createStreakAtRiskNotificationMessage({ translator, streak, locale, variantContext }),
  ]),
  ...NAMES.map(([label, name]): CopyCase => [
    `콕 제안 · ${label}`,
    (locale, variantContext) =>
      createNudgeSuggestionNotificationMessage({
        translator,
        friendName: name(locale),
        locale,
        variantContext,
      }),
  ]),
  ...NAMES.map(([label, name]): CopyCase => [
    `친구 완료 요약 한 명 · ${label}`,
    (locale, variantContext) =>
      createSocialDigestNotificationMessage({
        translator,
        kind: "single",
        friendName: name(locale),
        locale,
        variantContext,
      }),
  ]),
  ...COUNTS.map((completedFriendCount): CopyCase => [
    `친구 완료 요약 ${completedFriendCount}명`,
    (locale, variantContext) =>
      createSocialDigestNotificationMessage({
        translator,
        kind: "multiple",
        completedFriendCount,
        locale,
        variantContext,
      }),
  ]),
  ...(
    [
      ["전체 완료", 10, 10, false],
      ["90%", 9, 10, false],
      ["반올림 100%", 249, 250, false],
      ["1개 완료", 1, 10, false],
      ["2개 완료", 2, 10, false],
      ["0개 완료", 0, 5, false],
      ["할 일 없음", 0, 0, false],
      ["새 배지 · 1개 완료", 1, 10, true],
      ["새 배지 · 전체 완료", 10, 10, true],
    ] as const
  ).map(([label, completedCount, totalCount, hasNewCatBadge]): CopyCase => [
    `주간 성취 ${label}`,
    (locale, variantContext) =>
      createWeeklyAchievementNotificationMessage({
        translator,
        completedCount,
        totalCount,
        hasNewCatBadge,
        locale,
        variantContext,
      }),
  ]),
];

const WEATHER_CASES: readonly CopyCase[] = [
  ...TODO_TITLES.flatMap(([label, title]) =>
    (
      [
        ["비 · 다른 할 일 없음", "rain", 1],
        ["비 · 다른 할 일 1개", "rain", 2],
        ["비 · 다른 할 일 4개", "rain", 5],
        ["뇌우", "storm", 1],
        ["눈", "snow", 1],
      ] as const
    ).map(([hazardLabel, hazard, todoCount]): CopyCase => [
      `아침 날씨 할 일 ${hazardLabel} · ${label}`,
      (locale, variantContext) =>
        createWeatherMorningNotificationMessage({
          translator,
          briefing: {
            kind: "todoWet",
            hazard,
            todo: { id: 1, title, scheduledAt: AFTERNOON },
            todoIds: Array.from({ length: todoCount }, (_, index) => index + 1),
            precipitationChance: 70,
          },
          formatTime: formatTimeFor(locale),
          timezone: TIMEZONE,
          timeFormat: "TWELVE_HOUR",
          locale,
          variantContext,
        }),
    ]),
  ),
  ...[AFTERNOON, HALF_PAST].map((scheduledAt): CopyCase => [
    `아침 날씨 더위 · ${toIsoString(scheduledAt)}`,
    (locale, variantContext) =>
      createWeatherMorningNotificationMessage({
        translator,
        briefing: {
          kind: "todoHot",
          todo: { id: 1, title: "테니스", scheduledAt },
          todoIds: [1],
          peakApparentTemperature: 35.4,
        },
        formatTime: formatTimeFor(locale),
        timezone: TIMEZONE,
        timeFormat: "TWELVE_HOUR",
        locale,
        variantContext,
      }),
  ]),
  ...[true, false].flatMap((isSnow) =>
    [AFTERNOON, HALF_PAST].map((startsAt): CopyCase => [
      `아침 날씨 나중에 ${isSnow ? "눈" : "비"} · ${toIsoString(startsAt)}`,
      (locale, variantContext) =>
        createWeatherMorningNotificationMessage({
          translator,
          briefing: { kind: "wetLater", startsAt, isSnow },
          formatTime: formatTimeFor(locale),
          timezone: TIMEZONE,
          timeFormat: "TWELVE_HOUR",
          locale,
          variantContext,
        }),
    ]),
  ),
  ...WEATHER_CONDITIONS.map((condition): CopyCase => [
    `아침 날씨 요약 · ${condition}`,
    (locale, variantContext) =>
      createWeatherMorningNotificationMessage({
        translator,
        briefing: { kind: "summary", day: weatherDay(condition) },
        formatTime: formatTimeFor(locale),
        timezone: TIMEZONE,
        timeFormat: "TWELVE_HOUR",
        locale,
        variantContext,
      }),
  ]),
  [
    "아침 날씨 요약 · 눈일 수 있음",
    (locale, variantContext) =>
      createWeatherMorningNotificationMessage({
        translator,
        briefing: { kind: "summary", day: weatherDay("CLOUDY", { precipitationType: "MIXED" }) },
        formatTime: formatTimeFor(locale),
        timezone: TIMEZONE,
        timeFormat: "TWELVE_HOUR",
        locale,
        variantContext,
      }),
  ],
  ...[true, false].flatMap((isSnow) =>
    (["dawn", "morning", "afternoon", "evening", null] as const).flatMap((dayPart) =>
      [true, false].map((isChilly): CopyCase => [
        `저녁 날씨 내일 ${isSnow ? "눈" : "비"} · ${dayPart ?? "시간 모름"} · ${isChilly ? "쌀쌀함" : "보통"}`,
        (locale, variantContext) =>
          createWeatherEveningNotificationMessage({
            translator,
            briefing: {
              kind: "wetTomorrow",
              isSnow,
              dayPart,
              day: weatherDay("RAIN", { temperatureMin: 8.6 }),
              isChilly,
            },
            locale,
            variantContext,
          }),
      ]),
    ),
  ),
  ...WEATHER_CONDITIONS.flatMap((condition) =>
    [true, false].map((isChilly): CopyCase => [
      `저녁 날씨 내일 요약 · ${condition} · ${isChilly ? "쌀쌀함" : "보통"}`,
      (locale, variantContext) =>
        createWeatherEveningNotificationMessage({
          translator,
          briefing: { kind: "tomorrowSummary", day: weatherDay(condition), isChilly, isDry: false },
          locale,
          variantContext,
        }),
    ]),
  ),
  [
    "저녁 날씨 내일 요약 · 우산이 필요 없음",
    (locale, variantContext) =>
      createWeatherEveningNotificationMessage({
        translator,
        briefing: {
          kind: "tomorrowSummary",
          day: weatherDay("CLEAR"),
          isChilly: false,
          isDry: true,
        },
        locale,
        variantContext,
      }),
  ],
  [
    "아침 날씨 위치 없음",
    (locale, variantContext) =>
      createWeatherMorningFallbackNotificationMessage({ translator, locale, variantContext }),
  ],
  [
    "저녁 날씨 위치 없음",
    (locale, variantContext) =>
      createWeatherEveningFallbackNotificationMessage({ translator, locale, variantContext }),
  ],
];

const SOCIAL_CASES: readonly CopyCase[] = [
  ...NAMES.flatMap(([label, name]) =>
    NUDGE_REPLY_KINDS.map((replyKind): CopyCase => [
      `콕 답장 ${replyKind} · ${label}`,
      (locale, variantContext) =>
        createNudgeReplyNotificationMessage({
          translator,
          senderName: name(locale),
          todoTitle: "긴할일".repeat(10),
          replyKind,
          locale,
          variantContext,
        }),
    ]),
  ),
  ...NAMES.flatMap(([label, name]) =>
    TODO_TITLES.map(([titleLabel, todoTitle]): CopyCase => [
      `콕 감사 · ${label} · ${titleLabel}`,
      (locale, variantContext) =>
        createNudgeThanksNotificationMessage({
          translator,
          senderName: name(locale),
          todoTitle,
          locale,
          variantContext,
        }),
    ]),
  ),
  ...NAMES.flatMap(([label, name]): CopyCase[] => [
    [
      `친구 요청 · ${label}`,
      (locale, variantContext) =>
        createFollowRequestNotificationMessage({
          translator,
          senderName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `친구 수락 · ${label}`,
      (locale, variantContext) =>
        createFollowAcceptedNotificationMessage({
          translator,
          senderName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `초대 가입 · ${label}`,
      (locale, variantContext) =>
        createInviteJoinedNotificationMessage({
          translator,
          inviteeName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `초대 첫날 · ${label}`,
      (locale, variantContext) =>
        createInviteProgressNotificationMessage({
          translator,
          inviteeName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `초대 하루 더 · ${label}`,
      (locale, variantContext) =>
        createInviteQualifyReminderNotificationMessage({
          translator,
          inviterName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `콕 받음 · ${label} · 할 일 없음`,
      (locale, variantContext) =>
        createNudgeReceivedNotificationMessage({
          translator,
          senderName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `콕 받음 · ${label} · 할 일 없음 · 한마디`,
      (locale, variantContext) =>
        createNudgeReceivedNotificationMessage({
          translator,
          senderName: name(locale),
          message: USER_MESSAGE,
          locale,
          variantContext,
        }),
    ],
    [
      `할 일 만들기 콕 · ${label}`,
      (locale, variantContext) =>
        createTodoCreationNudgeNotificationMessage({
          translator,
          senderName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `할 일 만들기 콕 · ${label} · 한마디`,
      (locale, variantContext) =>
        createTodoCreationNudgeNotificationMessage({
          translator,
          senderName: name(locale),
          message: USER_MESSAGE,
          locale,
          variantContext,
        }),
    ],
    [
      `응원 · ${label}`,
      (locale, variantContext) =>
        createCheerReceivedNotificationMessage({
          translator,
          senderName: name(locale),
          locale,
          variantContext,
        }),
    ],
    [
      `응원 · ${label} · 한마디`,
      (locale, variantContext) =>
        createCheerReceivedNotificationMessage({
          translator,
          senderName: name(locale),
          message: USER_MESSAGE,
          locale,
          variantContext,
        }),
    ],
    [
      `친구 완료 · ${label}`,
      (locale, variantContext) =>
        createFriendCompletedNotificationMessage({
          translator,
          friendName: name(locale),
          locale,
          variantContext,
        }),
    ],
  ]),
  ...TODO_TITLES.flatMap(([titleLabel, todoTitle]): CopyCase[] => [
    [
      `콕 받음 · 할 일 ${titleLabel}`,
      (locale, variantContext) =>
        createNudgeReceivedNotificationMessage({
          translator,
          senderName: "민재",
          todoTitle,
          locale,
          variantContext,
        }),
    ],
    [
      `콕 받음 · 할 일 ${titleLabel} · 한마디`,
      (locale, variantContext) =>
        createNudgeReceivedNotificationMessage({
          translator,
          senderName: "민재",
          todoTitle,
          message: USER_MESSAGE,
          locale,
          variantContext,
        }),
    ],
  ]),
  ...(
    [
      [7, 1],
      [2, 1],
      [1, 1],
      [0, 2],
      [0, 1],
      [1, 0],
      [2, 0],
    ] as const
  ).map(([premiumDays, friendSlots]): CopyCase => [
    `초대 보상 프리미엄 ${premiumDays}일 · 친구 ${friendSlots}명`,
    (locale, variantContext) =>
      createInviteRewardedNotificationMessage({
        translator,
        premiumDays,
        friendSlots,
        locale,
        variantContext,
      }),
  ]),
  ...(
    [
      ...NAMES.map(([label, name]) => [label, name] as const),
      ["이름 없음", () => null],
      ["빈 이름", () => "   "],
    ] as const
  ).flatMap(([label, name]): CopyCase[] => [
    ...COUNTS.flatMap((commentCount) =>
      (["COMMENT", "REPLY"] as const).map((activityKind): CopyCase => [
        `${activityKind === "COMMENT" ? "댓글" : "답글"} ${commentCount}개 · ${label}`,
        (locale, variantContext) =>
          createTodoCommentNotificationMessage({
            translator,
            activityKind,
            commentCount,
            senderName: name(locale),
            todoTitle: "한강 산책",
            locale,
            variantContext,
          }),
      ]),
    ),
    [
      `댓글 좋아요 · ${label}`,
      (locale, variantContext) =>
        createTodoCommentNotificationMessage({
          translator,
          activityKind: "LIKE",
          senderName: name(locale),
          todoTitle: "한강 산책",
          locale,
          variantContext,
        }),
    ],
  ]),
];

const UNTITLED_COMMENT_CASES: readonly CopyCase[] = [
  { activityKind: "COMMENT", commentCount: 1 } as const,
  { activityKind: "COMMENT", commentCount: 2 } as const,
  { activityKind: "REPLY", commentCount: 1 } as const,
  { activityKind: "REPLY", commentCount: 2 } as const,
  { activityKind: "LIKE" } as const,
].map((activity): CopyCase => [
  `${activity.activityKind} ${"commentCount" in activity ? activity.commentCount : 1}개 · 할 일을 볼 수 없음`,
  (locale, variantContext) =>
    createTodoCommentNotificationMessage({
      translator,
      ...activity,
      senderName: "민재",
      todoTitle: null,
      locale,
      variantContext,
    }),
]);

const BILLING_NOW = new Date("2026-12-06T03:00:00.000Z");
const BILLING_ENDS = [
  ["오늘", new Date("2026-12-06T10:00:00.000Z")],
  ["내일", new Date("2026-12-07T00:00:00.000Z")],
  ["3일 뒤", new Date("2026-12-09T00:00:00.000Z")],
] as const;

const SYSTEM_CASES: readonly CopyCase[] = [
  ...(["day14", "day30"] as const).map((stage): CopyCase => [
    `복귀 ${stage}`,
    (locale, variantContext) =>
      createWinbackNotificationMessage({ translator, stage, locale, variantContext }),
  ]),
  ...[true, false].map((hasTodo): CopyCase => [
    `온보딩 1일 · 할 일 ${hasTodo ? "있음" : "없음"}`,
    (locale, variantContext) =>
      createOnboardingNotificationMessage({ translator, day: 1, hasTodo, locale, variantContext }),
  ]),
  ...([0, 2, 3] as const).map((day): CopyCase => [
    `온보딩 ${day}일`,
    (locale, variantContext) =>
      createOnboardingNotificationMessage({ translator, day, locale, variantContext }),
  ]),
  ...([5, 7] as const).flatMap((day) =>
    [0, 1, 7].map((completedCount): CopyCase => [
      `온보딩 ${day}일 · 완료 ${completedCount}개`,
      (locale, variantContext) =>
        createOnboardingNotificationMessage({
          translator,
          day,
          completedCount,
          locale,
          variantContext,
        }),
    ]),
  ),
  ...NOTIFICATION_MILESTONES.map((milestone): CopyCase => [
    `마일스톤 ${milestone}`,
    (locale) => createMilestoneNotificationMessage({ translator, milestone, locale }),
  ]),
  [
    "주간 리포트",
    (locale, variantContext) =>
      createWeeklyReportNotificationMessage({ translator, locale, variantContext }),
  ],
  [
    "월간 리포트",
    (locale, variantContext) =>
      createMonthlyReportNotificationMessage({ translator, locale, variantContext }),
  ],
  ["AI 제안", (locale) => createAiSuggestionNotificationMessage({ translator, locale })],
  ["결제 문제", (locale) => createBillingIssueNotificationMessage({ translator, locale })],
  [
    "프리미엄 지급 종료",
    (locale) => createPremiumGrantEndingNotificationMessage({ translator, locale }),
  ],
  ...[true, false].map((hasTodo): CopyCase => [
    `녹음 정리 완료 · 할 일 ${hasTodo ? "있음" : "없음"}`,
    (locale) => createVoiceNoteDigestReadyNotificationMessage({ translator, hasTodo, locale }),
  ]),
  ...BILLING_ENDS.flatMap(([label, endsAt]) =>
    [...SUBSCRIPTION_PLAN_TYPES, null].map((planType): CopyCase => [
      `체험 종료 · 자동 갱신 · ${planType ?? "요금제 모름"} · ${label}`,
      (locale, variantContext) =>
        createPremiumTrialEndingNotificationMessage({
          translator,
          locale,
          timezone: TIMEZONE,
          endsAt,
          now: BILLING_NOW,
          willRenew: true,
          planType,
          variantContext,
        }),
    ]),
  ),
  ...BILLING_ENDS.map(([label, endsAt]): CopyCase => [
    `체험 종료 · 해지 · ${label}`,
    (locale, variantContext) =>
      createPremiumTrialEndingNotificationMessage({
        translator,
        locale,
        timezone: TIMEZONE,
        endsAt,
        now: BILLING_NOW,
        willRenew: false,
        planType: "ANNUAL",
        variantContext,
      }),
  ]),
  ...BILLING_ENDS.map(([label, renewsAt]): CopyCase => [
    `연간 갱신 예정 · ${label}`,
    (locale, variantContext) =>
      createPremiumRenewalUpcomingNotificationMessage({
        translator,
        locale,
        timezone: TIMEZONE,
        renewsAt,
        now: BILLING_NOW,
        variantContext,
      }),
  ]),
  ...["Asia/Seoul", "America/Los_Angeles"].map((timezone): CopyCase => [
    `광고성 수신 동의 재확인 · ${timezone}`,
    (locale) =>
      createMarketingConsentReconfirmNotificationMessage({
        translator,
        locale,
        timezone,
        agreedAt: new Date("2024-11-08T20:00:00.000Z"),
      }),
  ]),
];

const RETENTION_CASES: readonly CopyCase[] = (
  [
    { stage: "D0", copyKey: "d0_no_todo" },
    { stage: "D1", copyKey: "d1_no_todo" },
    { stage: "D1", copyKey: "d1_has_todo_no_completion" },
    { stage: "D3", copyKey: "d3_restart" },
    { stage: "D7", copyKey: "d7_has_progress" },
    { stage: "D7", copyKey: "d7_restart" },
  ] as const
).map((selection): CopyCase => [
  `리텐션 ${selection.stage} ${selection.copyKey}`,
  (locale, { recipientId, occurrenceKey }) =>
    createRetentionNotificationMessage({
      translator,
      ...selection,
      locale,
      selectionContext: { recipientId, occurrenceKey },
    }),
]);

const NOTIFICATION_COPY_CASES: readonly CopyCase[] = [
  ...SCHEDULER_CASES,
  ...WEATHER_CASES,
  ...SOCIAL_CASES,
  ...UNTITLED_COMMENT_CASES,
  ...SYSTEM_CASES,
  ...RETENTION_CASES,
];

function variantContextOf(seed: number): NotificationVariantContext {
  return {
    campaignKey: "copy_render_v1",
    recipientId: `user-${seed}`,
    occurrenceKey: "2026-11-10",
  };
}

// variant 선택은 언어와 무관해(알림함 테스트가 copyKey로 확인한다) 케이스마다 seed를 한 번만 훑는다.
// 이 파일은 가장 무거운 unit spec이고, 동기 테스트는 부하로 벽시계 testTimeout을 넘기면 실패한다
const variantSeedsByCase = new Map<CopyCase[1], readonly number[]>();

function variantSeedsOf(create: CopyCase[1]): readonly number[] {
  const cached = variantSeedsByCase.get(create);
  if (cached != null) {
    return cached;
  }
  const seedByVariant = new Map<string, number>();
  for (let seed = 0; seed < SEED_COUNT; seed += 1) {
    const { variantId } = create("ko", variantContextOf(seed));
    if (!seedByVariant.has(variantId)) {
      seedByVariant.set(variantId, seed);
    }
  }
  const seeds = [...seedByVariant.values()];
  variantSeedsByCase.set(create, seeds);
  return seeds;
}

/** 고를 수 있는 variant를 모두 한 번씩 만든다. variantId 순으로 정렬한다. */
function renderEveryVariant(
  create: CopyCase[1],
  locale: SupportedLocale,
): { readonly seed: number; readonly message: NotificationMessage }[] {
  return variantSeedsOf(create)
    .map((seed) => ({ seed, message: create(locale, variantContextOf(seed)) }))
    .sort((a, b) => a.message.variantId.localeCompare(b.message.variantId));
}

describe.each(LOCALES)("%s 푸시 문구 렌더 스냅샷", (locale) => {
  it.each(NOTIFICATION_COPY_CASES)("%s", (_name, create) => {
    // When
    const rendered = renderEveryVariant(create, locale).map(({ message }) => ({
      variantId: message.variantId,
      title: message.title,
      body: message.body,
    }));

    // Then
    expect(rendered).toMatchSnapshot();
  });
});

describe.each(LOCALES)("%s 알림함 다시 렌더링", (locale) => {
  const otherLocale: SupportedLocale = locale === "ko" ? "en" : "ko";

  it.each(NOTIFICATION_COPY_CASES)("%s", (_name, create) => {
    for (const { seed, message } of renderEveryVariant(create, locale)) {
      // Given
      // 저장했다 읽은 것처럼 JSON을 거친 사실
      const other = create(otherLocale, variantContextOf(seed));
      const stored = {
        copyKey: message.copyKey,
        copyFacts: JSON.parse(JSON.stringify(message.copyFacts)),
      };

      // When
      const sameLocale = renderNotificationCopy(stored, { translator, locale });
      const switchedLocale = renderNotificationCopy(stored, { translator, locale: otherLocale });

      // Then
      expect(other.copyKey).toBe(message.copyKey);
      expect(other.copyFacts).toEqual(message.copyFacts);
      expect(sameLocale).toEqual({ title: message.title, body: message.body });
      expect(switchedLocale).toEqual({ title: other.title, body: other.body });
    }
  });
});

describe("renderNotificationCopy — 저장 문구로 되돌아가는 경우", () => {
  it.each([
    ["모르는 템플릿", { copyKey: "scheduler.UNKNOWN.v1", copyFacts: {} }],
    ["없앤 템플릿", { copyKey: "scheduler.MORNING_REMINDER.v2", copyFacts: { count: 3 } }],
    ["없앤 variant", { copyKey: "scheduler.EVENING_STREAK.v1", copyFacts: { streak: 3 } }],
    ["재료가 늘어난 템플릿", { copyKey: "scheduler.EVENING_NONE.default", copyFacts: {} }],
    ["모르는 variant", { copyKey: "scheduler.MORNING_LEFTOVER.v9", copyFacts: { count: 1 } }],
    ["점이 없는 키", { copyKey: "MORNING_LEFTOVER", copyFacts: {} }],
    [
      "맞지 않는 사실",
      { copyKey: "scheduler.MORNING_LEFTOVER.default", copyFacts: { count: "3" } },
    ],
    ["사실 없음", { copyKey: "scheduler.MORNING_LEFTOVER.default", copyFacts: null }],
    [
      "시간대 없는 날씨 사실",
      {
        copyKey: "weather.MORNING_RAIN_LATER.default",
        copyFacts: { startsAt: "2026-07-16T06:00:00.000Z", timezone: null },
      },
    ],
  ] as const)("%s이면 null을 돌려준다", (_label, stored) => {
    // When
    const copy = renderNotificationCopy(stored, { translator, locale: "en" });

    // Then
    expect(copy).toBeNull();
  });

  it("더 보내지 않는 쉬는 사람 권유 단계도 알림함에서 읽는다", () => {
    // When
    const copies = ["DAY3", "DAY7", "DAY21"].map((stage) =>
      renderNotificationCopy(
        { copyKey: `system.WINBACK_${stage}.v1`, copyFacts: {} },
        { translator, locale: "en" },
      ),
    );

    // Then
    expect(copies).not.toContain(null);
  });

  it("광고성 표기 같은 푸시 전용 장식을 붙이지 않는다", () => {
    // Given
    const message = createWeeklyReportNotificationMessage({ translator, locale: "ko" });

    // When
    const copy = renderNotificationCopy(message, { translator, locale: "ko" });

    // Then
    expect(copy?.title.startsWith("(광고)")).toBe(false);
    expect(copy).toEqual({ title: message.title, body: message.body });
  });
});
