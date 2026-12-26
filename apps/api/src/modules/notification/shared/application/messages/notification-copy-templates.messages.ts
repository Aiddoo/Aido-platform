import {
  NUDGE_REPLY_KINDS,
  SUBSCRIPTION_PLAN_TYPES,
  TIME_FORMATS,
  type TimeFormat,
  USER_PREFERENCE_DEFAULTS,
  WEATHER_CONDITIONS,
  WEATHER_DAY_PARTS,
} from "@aido/api/vocabulary";
import { z } from "zod";

import type {
  NotificationCopy,
  NotificationCopyCatalog,
  NotificationCopyText,
} from "./notification-copy-catalog.messages.js";
import {
  formatBillingDate,
  formatConsentDate,
  formatWallClockTime,
  formatWeatherNotificationTime,
} from "./notification-copy-format.messages.js";
import {
  createNotificationLabelPreview,
  defineNotificationCopy,
  type NotificationCopyContext,
} from "./notification-copy.messages.js";

const noFacts = z.object({});
const countFacts = z.object({ count: z.number() });
const streakFacts = z.object({ streak: z.number() });
const nameFact = z.string().nullable();
const instantFact = z.iso.datetime();
/** 옛 사실에는 시간대가 없을 수 있어 그때는 다시 렌더링하지 않는다 */
const timezoneFact = z.string().nullable();
/** 1.17.1 전 사실에는 시각 표기가 없어 기본값(12시간)으로 다시 렌더링한다 */
const timeFormatFact = z.enum(TIME_FORMATS).default(USER_PREFERENCE_DEFAULTS.TIME_FORMAT);

type StaticVariant = { readonly title: NotificationCopyText; readonly body: NotificationCopyText };

function staticCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: noFacts,
    render: (variant, _facts, context) => context.copy(variant),
  });
}

function countCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: countFacts,
    render: (variant, { count }, context) => context.copy(variant, { count }),
  });
}

function streakCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: streakFacts,
    render: (variant, { streak }, context) => context.copy(variant, { streak, next: streak + 1 }),
  });
}

/** 제목 자리에 할 일 이름만 쓰는 알림이라 이름을 제목 길이까지 보인다 */
function todoTitleCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: z.object({ todoTitle: z.string() }),
    render: (variant, { todoTitle }, context) =>
      context.copy(variant, { todoTitle: context.titlePreview(todoTitle) }),
  });
}

/** 저장한 시각을 그 언어·시간대로 쓴다. 푸시를 만들 때는 호출자가 준 표시 함수를 그대로 쓴다. */
function weatherTime(
  context: NotificationCopyContext,
  {
    instant,
    timezone,
    timeFormat,
  }: {
    readonly instant: string;
    readonly timezone: string | null;
    readonly timeFormat: TimeFormat;
  },
): string | null {
  const at = new Date(instant);
  if (context.overrides.formatTime != null) {
    return context.overrides.formatTime(at);
  }
  return timezone == null
    ? null
    : formatWeatherNotificationTime(at, { locale: context.locale, timezone, timeFormat });
}

function todoWeatherCopy({
  variant,
  facts,
  context,
  values = {},
}: {
  readonly variant: StaticVariant;
  readonly facts: {
    readonly scheduledAt: string;
    readonly timezone: string | null;
    readonly timeFormat: TimeFormat;
    readonly todoTitle: string;
  };
  readonly context: NotificationCopyContext;
  readonly values?: Readonly<Record<string, string | number>>;
}): NotificationCopy | null {
  const time = weatherTime(context, {
    instant: facts.scheduledAt,
    timezone: facts.timezone,
    timeFormat: facts.timeFormat,
  });
  return time == null
    ? null
    : context.copy(variant, { ...values, time, todoTitle: context.preview(facts.todoTitle) });
}

/** 날짜 없는 벽시계 할 일. 저장된 시각 그대로 보이고 시간대로 옮기지 않는다 */
const wallClockTodoFacts = z.object({
  todoTitle: z.string(),
  localTime: z.iso.time({ precision: -1 }),
  timeFormat: z.enum(TIME_FORMATS),
});

function wallClockTime(
  context: NotificationCopyContext,
  facts: { readonly localTime: string; readonly timeFormat: TimeFormat },
): string {
  return formatWallClockTime(facts.localTime, {
    locale: context.locale,
    timeFormat: facts.timeFormat,
  });
}

/** 받는 사람 달력으로 센 남은 일수(0 = 오늘) */
function remainingDays(context: NotificationCopyContext, days: number): string {
  const phrases = context.parts.remainingDays;
  if (days <= 0) {
    return phrases.today;
  }
  if (days === 1) {
    return phrases.tomorrow;
  }
  return context.text(phrases.later, { days });
}

function trialEndingCancelledTitle(
  variant: {
    readonly title: NotificationCopyText;
    readonly titleToday: NotificationCopyText;
    readonly titleTomorrow: NotificationCopyText;
  },
  days: number,
): NotificationCopyText {
  if (days <= 0) {
    return variant.titleToday;
  }
  if (days === 1) {
    return variant.titleTomorrow;
  }
  return variant.title;
}

function inviteRewardedBody(
  variant: {
    readonly bodyBoth: NotificationCopyText;
    readonly bodyPremium: NotificationCopyText;
    readonly bodyFriends: NotificationCopyText;
  },
  { premiumDays, friendSlots }: { readonly premiumDays: number; readonly friendSlots: number },
): NotificationCopyText {
  if (premiumDays > 0 && friendSlots > 0) {
    return variant.bodyBoth;
  }
  if (premiumDays > 0) {
    return variant.bodyPremium;
  }
  return variant.bodyFriends;
}

const billingFacts = z.object({ days: z.number(), at: instantFact, timezone: z.string() });

function billingDate(
  context: NotificationCopyContext,
  facts: { readonly at: string; readonly timezone: string },
): string {
  return formatBillingDate(new Date(facts.at), {
    locale: context.locale,
    timezone: facts.timezone,
  });
}

const laterWeatherFacts = z.object({
  startsAt: instantFact,
  timezone: timezoneFact,
  timeFormat: timeFormatFact,
});

const todoWeatherFacts = z.object({
  scheduledAt: instantFact,
  timezone: timezoneFact,
  timeFormat: timeFormatFact,
  todoTitle: z.string(),
});

export const SCHEDULER_COPY = {
  TODO_REMINDER_CUSTOM: defineNotificationCopy({
    key: "scheduler.TODO_REMINDER_CUSTOM",
    variants: (catalog) => catalog.scheduler.TODO_REMINDER_CUSTOM,
    facts: z.object({ todoTitle: z.string(), minutes: z.number() }),
    render: (variant, { todoTitle, minutes }, context) =>
      context.copy(variant, { todoTitle: context.titlePreview(todoTitle), count: minutes }),
  }),
  TODO_REMINDER_60MIN: todoTitleCopy(
    "scheduler.TODO_REMINDER_60MIN",
    (catalog) => catalog.scheduler.TODO_REMINDER_60MIN,
  ),
  TODO_REMINDER_10MIN: todoTitleCopy(
    "scheduler.TODO_REMINDER_10MIN",
    (catalog) => catalog.scheduler.TODO_REMINDER_10MIN,
  ),
  TODO_REMINDER_SNOOZED: todoTitleCopy(
    "scheduler.TODO_REMINDER_SNOOZED",
    (catalog) => catalog.scheduler.TODO_REMINDER_SNOOZED,
  ),
  TODO_REMINDER_SNOOZED_BEFORE_START: todoTitleCopy(
    "scheduler.TODO_REMINDER_SNOOZED_BEFORE_START",
    (catalog) => catalog.scheduler.TODO_REMINDER_SNOOZED_BEFORE_START,
  ),
  TODO_SERIES_PAUSED: staticCopy(
    "scheduler.TODO_SERIES_PAUSED",
    (catalog) => catalog.scheduler.TODO_SERIES_PAUSED,
  ),
  MORNING_PAUSED: staticCopy(
    "scheduler.MORNING_PAUSED",
    (catalog) => catalog.scheduler.MORNING_PAUSED,
  ),
  MORNING_TODO_TIMED: defineNotificationCopy({
    key: "scheduler.MORNING_TODO_TIMED",
    variants: (catalog) => catalog.scheduler.MORNING_TODO_TIMED,
    facts: wallClockTodoFacts.extend({ count: z.number() }),
    render: (variant, facts, context) =>
      context.copy(variant, {
        count: facts.count,
        time: wallClockTime(context, facts),
        todoTitle: context.preview(facts.todoTitle),
      }),
  }),
  MORNING_TODO_UNTIMED: defineNotificationCopy({
    key: "scheduler.MORNING_TODO_UNTIMED",
    variants: (catalog) => catalog.scheduler.MORNING_TODO_UNTIMED,
    facts: countFacts.extend({ todoTitle: z.string().nullable() }),
    render: (variant, { count, todoTitle }, context) =>
      todoTitle == null
        ? context.copy(variant, { count })
        : context.copy(
            { title: variant.title, body: variant.bodyWithTodo },
            { count, todoTitle: context.preview(todoTitle) },
          ),
  }),
  MORNING_TODO_SINGLE: defineNotificationCopy({
    key: "scheduler.MORNING_TODO_SINGLE",
    variants: (catalog) => catalog.scheduler.MORNING_TODO_SINGLE,
    facts: wallClockTodoFacts.extend({ localTime: wallClockTodoFacts.shape.localTime.nullable() }),
    render: (variant, { todoTitle, localTime, timeFormat }, context) => {
      const values = { todoTitle: context.preview(todoTitle) };
      return localTime == null
        ? context.copy(variant, values)
        : context.copy(
            { title: variant.title, body: variant.bodyWithTime },
            { ...values, time: wallClockTime(context, { localTime, timeFormat }) },
          );
    },
  }),
  MORNING_LEFTOVER: countCopy(
    "scheduler.MORNING_LEFTOVER",
    (catalog) => catalog.scheduler.MORNING_LEFTOVER,
  ),
  MORNING_NO_TODO: staticCopy(
    "scheduler.MORNING_NO_TODO",
    (catalog) => catalog.scheduler.MORNING_NO_TODO,
  ),
  EVENING_TOMORROW_TIMED: defineNotificationCopy({
    key: "scheduler.EVENING_TOMORROW_TIMED",
    variants: (catalog) => catalog.scheduler.EVENING_TOMORROW_TIMED,
    facts: wallClockTodoFacts,
    render: (variant, facts, context) =>
      context.copy(variant, {
        time: wallClockTime(context, facts),
        todoTitle: context.preview(facts.todoTitle),
      }),
  }),
  EVENING_TOMORROW_TODOS: countCopy(
    "scheduler.EVENING_TOMORROW_TODOS",
    (catalog) => catalog.scheduler.EVENING_TOMORROW_TODOS,
  ),
  EVENING_TOMORROW_EMPTY: countCopy(
    "scheduler.EVENING_TOMORROW_EMPTY",
    (catalog) => catalog.scheduler.EVENING_TOMORROW_EMPTY,
  ),
  EVENING_TOMORROW_EMPTY_SINGLE: staticCopy(
    "scheduler.EVENING_TOMORROW_EMPTY_SINGLE",
    (catalog) => catalog.scheduler.EVENING_TOMORROW_EMPTY_SINGLE,
  ),
  EVENING_PARTIAL: defineNotificationCopy({
    key: "scheduler.EVENING_PARTIAL",
    variants: (catalog) => catalog.scheduler.EVENING_PARTIAL,
    facts: z.object({ completed: z.number(), remaining: z.number() }),
    render: (variant, { completed, remaining }, context) =>
      context.copy(variant, { done: completed, count: remaining }),
  }),
  EVENING_ONE_LEFT: defineNotificationCopy({
    key: "scheduler.EVENING_ONE_LEFT",
    variants: (catalog) => catalog.scheduler.EVENING_ONE_LEFT,
    facts: z.object({ todoTitle: z.string() }),
    render: (variant, { todoTitle }, context) =>
      context.copy(variant, { todoTitle: context.preview(todoTitle) }),
  }),
  EVENING_NONE: countCopy("scheduler.EVENING_NONE", (catalog) => catalog.scheduler.EVENING_NONE),
  EVENING_STREAK: streakCopy(
    "scheduler.EVENING_STREAK",
    (catalog) => catalog.scheduler.EVENING_STREAK,
  ),
  EVENING_STREAK_7: staticCopy(
    "scheduler.EVENING_STREAK_7",
    (catalog) => catalog.scheduler.EVENING_STREAK_7,
  ),
  EVENING_STREAK_14: staticCopy(
    "scheduler.EVENING_STREAK_14",
    (catalog) => catalog.scheduler.EVENING_STREAK_14,
  ),
  EVENING_STREAK_30: streakCopy(
    "scheduler.EVENING_STREAK_30",
    (catalog) => catalog.scheduler.EVENING_STREAK_30,
  ),
  EVENING_STREAK_RISK_PARTIAL: defineNotificationCopy({
    key: "scheduler.EVENING_STREAK_RISK_PARTIAL",
    variants: (catalog) => catalog.scheduler.EVENING_STREAK_RISK_PARTIAL,
    facts: streakFacts.extend({ remaining: z.number() }),
    render: (variant, facts, context) =>
      context.copy(variant, { streak: facts.streak, remaining: facts.remaining }),
  }),
  EVENING_STREAK_RISK_NONE: streakCopy(
    "scheduler.EVENING_STREAK_RISK_NONE",
    (catalog) => catalog.scheduler.EVENING_STREAK_RISK_NONE,
  ),
  LUNCH_NUDGE: staticCopy("scheduler.LUNCH_NUDGE", (catalog) => catalog.scheduler.LUNCH_NUDGE),
  STREAK_AT_RISK: streakCopy(
    "scheduler.STREAK_AT_RISK",
    (catalog) => catalog.scheduler.STREAK_AT_RISK,
  ),
};

export const WEATHER_COPY = {
  MORNING_TODO_RAIN: defineNotificationCopy({
    key: "weather.MORNING_TODO_RAIN",
    variants: (catalog) => catalog.weather.MORNING_TODO_RAIN,
    facts: todoWeatherFacts.extend({ precipChance: z.number(), otherCount: z.number() }),
    render: (variant, facts, context) =>
      todoWeatherCopy({
        variant: {
          title: variant.title,
          body: facts.otherCount > 0 ? variant.bodyWithOthers : variant.body,
        },
        facts,
        context,
        values: { precipChance: facts.precipChance, count: facts.otherCount },
      }),
  }),
  MORNING_TODO_STORM: defineNotificationCopy({
    key: "weather.MORNING_TODO_STORM",
    variants: (catalog) => catalog.weather.MORNING_TODO_STORM,
    facts: todoWeatherFacts,
    render: (variant, facts, context) => todoWeatherCopy({ variant, facts, context }),
  }),
  MORNING_TODO_SNOW: defineNotificationCopy({
    key: "weather.MORNING_TODO_SNOW",
    variants: (catalog) => catalog.weather.MORNING_TODO_SNOW,
    facts: todoWeatherFacts,
    render: (variant, facts, context) => todoWeatherCopy({ variant, facts, context }),
  }),
  MORNING_TODO_HEAT: defineNotificationCopy({
    key: "weather.MORNING_TODO_HEAT",
    variants: (catalog) => catalog.weather.MORNING_TODO_HEAT,
    facts: todoWeatherFacts.extend({ apparentTemp: z.number() }),
    render: (variant, facts, context) =>
      todoWeatherCopy({
        variant,
        facts,
        context,
        values: { apparentTemp: facts.apparentTemp },
      }),
  }),
  MORNING_RAIN_LATER: defineNotificationCopy({
    key: "weather.MORNING_RAIN_LATER",
    variants: (catalog) => catalog.weather.MORNING_RAIN_LATER,
    facts: laterWeatherFacts,
    render: (variant, facts, context) => {
      const time = weatherTime(context, {
        instant: facts.startsAt,
        timezone: facts.timezone,
        timeFormat: facts.timeFormat,
      });
      return time == null ? null : context.copy(variant, { time });
    },
  }),
  MORNING_SNOW_LATER: defineNotificationCopy({
    key: "weather.MORNING_SNOW_LATER",
    variants: (catalog) => catalog.weather.MORNING_SNOW_LATER,
    facts: laterWeatherFacts,
    render: (variant, facts, context) => {
      const time = weatherTime(context, {
        instant: facts.startsAt,
        timezone: facts.timezone,
        timeFormat: facts.timeFormat,
      });
      return time == null ? null : context.copy(variant, { time });
    },
  }),
  MORNING_SUMMARY: defineNotificationCopy({
    key: "weather.MORNING_SUMMARY",
    variants: (catalog) => catalog.weather.MORNING_SUMMARY,
    facts: z.object({
      condition: z.enum(WEATHER_CONDITIONS),
      tempMin: z.number(),
      tempMax: z.number(),
      precipChance: z.number(),
      // 2.0.0 전 사실에는 없어 비인지 눈인지 모르는 것으로 본다
      maySnow: z.boolean().default(true),
    }),
    render: (variant, facts, context) =>
      context.copy(
        { title: variant.title, body: facts.maySnow ? variant.bodyMaybeSnow : variant.body },
        {
          condition: context.parts.weatherCondition[facts.condition],
          tempMin: facts.tempMin,
          tempMax: facts.tempMax,
          precipChance: facts.precipChance,
        },
      ),
  }),
  EVENING_RAIN: defineNotificationCopy({
    key: "weather.EVENING_RAIN",
    variants: (catalog) => catalog.weather.EVENING_RAIN,
    facts: z.object({
      dayPart: z.enum(WEATHER_DAY_PARTS).nullable(),
      chillyTemp: z.number().nullable(),
    }),
    render: (variant, { dayPart, chillyTemp }, context) => ({
      title:
        dayPart == null
          ? context.text(variant.title)
          : context.text(variant.titleWithDayPart, {
              dayPart: context.parts.weatherDayPart[dayPart],
            }),
      body:
        chillyTemp == null
          ? context.text(variant.body)
          : context.text(variant.bodyChilly, { chillyTemp }),
    }),
  }),
  EVENING_SNOW: defineNotificationCopy({
    key: "weather.EVENING_SNOW",
    variants: (catalog) => catalog.weather.EVENING_SNOW,
    facts: z.object({
      dayPart: z.enum(WEATHER_DAY_PARTS).nullable(),
      chillyTemp: z.number().nullable(),
    }),
    render: (variant, { dayPart, chillyTemp }, context) => ({
      title:
        dayPart == null
          ? context.text(variant.title)
          : context.text(variant.titleWithDayPart, {
              dayPart: context.parts.weatherDayPart[dayPart],
            }),
      body:
        chillyTemp == null
          ? context.text(variant.body)
          : context.text(variant.bodyChilly, { chillyTemp }),
    }),
  }),
  EVENING_SUMMARY: defineNotificationCopy({
    key: "weather.EVENING_SUMMARY",
    variants: (catalog) => catalog.weather.EVENING_SUMMARY,
    facts: z.object({
      condition: z.enum(WEATHER_CONDITIONS),
      tempMin: z.number(),
      tempMax: z.number(),
      isChilly: z.boolean(),
      // 2.0.0 전 사실에는 없어 우산이 필요 없다고 말하지 않는다
      isDry: z.boolean().default(false),
    }),
    render: (variant, facts, context) => {
      const values = {
        condition: context.parts.weatherCondition[facts.condition],
        tempMin: facts.tempMin,
        tempMax: facts.tempMax,
      };
      return facts.isChilly
        ? context.copy({ title: variant.titleChilly, body: variant.bodyChilly }, values)
        : context.copy(
            { title: variant.title, body: facts.isDry ? variant.bodyDry : variant.body },
            values,
          );
    },
  }),
};

export const WEATHER_FALLBACK_COPY = {
  MORNING: staticCopy("weatherFallback.MORNING", (catalog) => catalog.weatherFallback.MORNING),
  EVENING: staticCopy("weatherFallback.EVENING", (catalog) => catalog.weatherFallback.EVENING),
};

const senderFacts = z.object({ senderName: nameFact });
const senderTodoFacts = senderFacts.extend({ todoTitle: z.string().nullable() });
const friendFacts = z.object({ friendName: nameFact });

function senderCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: senderFacts,
    render: (variant, facts, context) =>
      context.copy(variant, context.names("sender", facts.senderName)),
  });
}

function friendCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, StaticVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: friendFacts,
    render: (variant, facts, context) =>
      context.copy(variant, context.names("friend", facts.friendName)),
  });
}

type OptionalTodoVariant = StaticVariant & { readonly bodyWithTodo: NotificationCopyText };

/** 할 일 제목이 있으면 `bodyWithTodo`, 없거나 공백뿐이면 `body`를 쓴다 */
function senderTodoCopy({
  variant,
  facts,
  context,
  values = {},
}: {
  readonly variant: OptionalTodoVariant;
  readonly facts: z.infer<typeof senderTodoFacts>;
  readonly context: NotificationCopyContext;
  readonly values?: Readonly<Record<string, string | number>>;
}): NotificationCopy {
  const { senderName, todoTitle } = facts;
  const nameValues = context.names("sender", senderName);
  return todoTitle == null || todoTitle.trim() === ""
    ? context.copy(variant, { ...nameValues, ...values })
    : context.copy(
        { title: variant.title, body: variant.bodyWithTodo },
        { ...nameValues, ...values, todoTitle: context.preview(todoTitle) },
      );
}

function todoCommentCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, OptionalTodoVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: senderTodoFacts,
    render: (variant, facts, context) => senderTodoCopy({ variant, facts, context }),
  });
}

function todoCommentChainCopy(
  key: string,
  variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, OptionalTodoVariant>>,
) {
  return defineNotificationCopy({
    key,
    variants,
    facts: senderTodoFacts.extend({ count: z.number() }),
    render: (variant, facts, context) =>
      senderTodoCopy({ variant, facts, context, values: { count: facts.count } }),
  });
}

function previewedName(context: NotificationCopyContext, name: string | null): string | null {
  return name == null
    ? null
    : createNotificationLabelPreview({ label: name, locale: context.locale });
}

export const SOCIAL_COPY = {
  NUDGE_REPLIED: defineNotificationCopy({
    key: "social.NUDGE_REPLIED",
    variants: (catalog) => catalog.social.NUDGE_REPLIED,
    facts: z.object({
      senderName: nameFact,
      todoTitle: z.string(),
      replyKind: z.enum(NUDGE_REPLY_KINDS),
    }),
    render: (variant, facts, context) =>
      senderTodoCopy({
        variant,
        facts: { ...facts, senderName: previewedName(context, facts.senderName) },
        context,
        values: { reply: context.parts.nudgeReply[facts.replyKind] },
      }),
  }),
  NUDGE_THANKED: defineNotificationCopy({
    key: "social.NUDGE_THANKED",
    variants: (catalog) => catalog.social.NUDGE_THANKED,
    facts: z.object({ senderName: nameFact, todoTitle: z.string() }),
    render: (variant, facts, context) =>
      senderTodoCopy({
        variant,
        facts: { ...facts, senderName: previewedName(context, facts.senderName) },
        context,
      }),
  }),
  FOLLOW_NEW: senderCopy("social.FOLLOW_NEW", (catalog) => catalog.social.FOLLOW_NEW),
  FOLLOW_ACCEPTED: senderCopy(
    "social.FOLLOW_ACCEPTED",
    (catalog) => catalog.social.FOLLOW_ACCEPTED,
  ),
  FOLLOW_NEW_UNNAMED: staticCopy(
    "social.FOLLOW_NEW_UNNAMED",
    (catalog) => catalog.social.FOLLOW_NEW_UNNAMED,
  ),
  FOLLOW_ACCEPTED_UNNAMED: staticCopy(
    "social.FOLLOW_ACCEPTED_UNNAMED",
    (catalog) => catalog.social.FOLLOW_ACCEPTED_UNNAMED,
  ),
  INVITE_PROGRESS: defineNotificationCopy({
    key: "social.INVITE_PROGRESS",
    variants: (catalog) => catalog.social.INVITE_PROGRESS,
    facts: z.object({ inviteeName: nameFact }),
    render: (variant, facts, context) =>
      context.copy(variant, context.names("invitee", previewedName(context, facts.inviteeName))),
  }),
  INVITE_QUALIFY_REMINDER: defineNotificationCopy({
    key: "social.INVITE_QUALIFY_REMINDER",
    variants: (catalog) => catalog.social.INVITE_QUALIFY_REMINDER,
    facts: z.object({ inviterName: nameFact }),
    render: (variant, facts, context) =>
      context.copy(variant, context.names("inviter", previewedName(context, facts.inviterName))),
  }),
  INVITE_JOINED: defineNotificationCopy({
    key: "social.INVITE_JOINED",
    variants: (catalog) => catalog.social.INVITE_JOINED,
    facts: z.object({ inviteeName: nameFact }),
    render: (variant, facts, context) =>
      context.copy(variant, context.names("invitee", previewedName(context, facts.inviteeName))),
  }),
  INVITE_REWARDED: defineNotificationCopy({
    key: "social.INVITE_REWARDED",
    variants: (catalog) => catalog.social.INVITE_REWARDED,
    facts: z.object({ premiumDays: z.number(), friendSlots: z.number() }),
    render: (variant, { premiumDays, friendSlots }, context) => {
      const values = {
        premium: context.text(variant.premium, { count: premiumDays }),
        friends: context.text(variant.friends, { count: friendSlots }),
      };
      const body = inviteRewardedBody(variant, { premiumDays, friendSlots });
      return context.copy({ title: variant.title, body }, values);
    },
  }),
  NUDGE_RECEIVED: defineNotificationCopy({
    key: "social.NUDGE_RECEIVED",
    variants: (catalog) => catalog.social.NUDGE_RECEIVED,
    facts: senderTodoFacts,
    render: (variant, facts, context) => senderTodoCopy({ variant, facts, context }),
  }),
  NUDGE_RECEIVED_WITH_MESSAGE: defineNotificationCopy({
    key: "social.NUDGE_RECEIVED_WITH_MESSAGE",
    variants: (catalog) => catalog.social.NUDGE_RECEIVED_WITH_MESSAGE,
    facts: senderTodoFacts.extend({ message: z.string() }),
    render: (variant, facts, context) =>
      senderTodoCopy({ variant, facts, context, values: { message: facts.message } }),
  }),
  REMIND_NUDGE_RECEIVED: senderCopy(
    "social.REMIND_NUDGE_RECEIVED",
    (catalog) => catalog.social.REMIND_NUDGE_RECEIVED,
  ),
  REMIND_NUDGE_RECEIVED_WITH_MESSAGE: defineNotificationCopy({
    key: "social.REMIND_NUDGE_RECEIVED_WITH_MESSAGE",
    variants: (catalog) => catalog.social.REMIND_NUDGE_RECEIVED_WITH_MESSAGE,
    facts: z.object({ senderName: nameFact, message: z.string() }),
    render: (variant, facts, context) =>
      context.copy(variant, {
        ...context.names("sender", facts.senderName),
        message: facts.message,
      }),
  }),
  CHEER_RECEIVED: defineNotificationCopy({
    key: "social.CHEER_RECEIVED",
    variants: (catalog) => catalog.social.CHEER_RECEIVED,
    facts: z.object({ senderName: nameFact, message: z.string() }),
    render: (variant, facts, context) =>
      context.copy(variant, {
        ...context.names("sender", facts.senderName),
        message: facts.message,
      }),
  }),
  CHEER_RECEIVED_NO_MESSAGE: senderCopy(
    "social.CHEER_RECEIVED_NO_MESSAGE",
    (catalog) => catalog.social.CHEER_RECEIVED_NO_MESSAGE,
  ),
  FRIEND_COMPLETED: friendCopy(
    "social.FRIEND_COMPLETED",
    (catalog) => catalog.social.FRIEND_COMPLETED,
  ),
  SOCIAL_DIGEST_MULTI: defineNotificationCopy({
    key: "social.SOCIAL_DIGEST_MULTI",
    variants: (catalog) => catalog.social.SOCIAL_DIGEST_MULTI,
    facts: z.object({ completedFriendCount: z.number() }),
    render: (variant, facts, context) =>
      context.copy(variant, { count: facts.completedFriendCount }),
  }),
  SOCIAL_DIGEST_SINGLE: friendCopy(
    "social.SOCIAL_DIGEST_SINGLE",
    (catalog) => catalog.social.SOCIAL_DIGEST_SINGLE,
  ),
  NUDGE_SUGGEST: friendCopy("social.NUDGE_SUGGEST", (catalog) => catalog.social.NUDGE_SUGGEST),
  TODO_COMMENT: todoCommentCopy("social.TODO_COMMENT", (catalog) => catalog.social.TODO_COMMENT),
  TODO_COMMENT_CHAIN: todoCommentChainCopy(
    "social.TODO_COMMENT_CHAIN",
    (catalog) => catalog.social.TODO_COMMENT_CHAIN,
  ),
  TODO_COMMENT_REPLY: todoCommentCopy(
    "social.TODO_COMMENT_REPLY",
    (catalog) => catalog.social.TODO_COMMENT_REPLY,
  ),
  TODO_COMMENT_REPLY_CHAIN: todoCommentChainCopy(
    "social.TODO_COMMENT_REPLY_CHAIN",
    (catalog) => catalog.social.TODO_COMMENT_REPLY_CHAIN,
  ),
  TODO_COMMENT_LIKE: todoCommentCopy(
    "social.TODO_COMMENT_LIKE",
    (catalog) => catalog.social.TODO_COMMENT_LIKE,
  ),
};

export const SYSTEM_COPY = {
  // 3·7·21일은 더 보내지 않는다. 이미 보낸 알림을 알림함이 읽으려고 남긴다
  WINBACK_DAY3: staticCopy("system.WINBACK_DAY3", (catalog) => catalog.system.WINBACK_DAY3),
  WINBACK_DAY7: staticCopy("system.WINBACK_DAY7", (catalog) => catalog.system.WINBACK_DAY7),
  WINBACK_DAY14: staticCopy("system.WINBACK_DAY14", (catalog) => catalog.system.WINBACK_DAY14),
  WINBACK_DAY21: staticCopy("system.WINBACK_DAY21", (catalog) => catalog.system.WINBACK_DAY21),
  WINBACK_DAY30: staticCopy("system.WINBACK_DAY30", (catalog) => catalog.system.WINBACK_DAY30),
  WEEKLY_ACHIEVEMENT: defineNotificationCopy({
    key: "system.WEEKLY_ACHIEVEMENT",
    variants: (catalog) => catalog.system.WEEKLY_ACHIEVEMENT,
    facts: z.object({ completedCount: z.number() }),
    render: (variant, facts, context) => context.copy(variant, { count: facts.completedCount }),
  }),
  WEEKLY_ACHIEVEMENT_PERFECT: defineNotificationCopy({
    key: "system.WEEKLY_ACHIEVEMENT_PERFECT",
    variants: (catalog) => catalog.system.WEEKLY_ACHIEVEMENT_PERFECT,
    facts: z.object({ completedCount: z.number() }),
    render: (variant, facts, context) => context.copy(variant, { count: facts.completedCount }),
  }),
  WEEKLY_ACHIEVEMENT_ALMOST: defineNotificationCopy({
    key: "system.WEEKLY_ACHIEVEMENT_ALMOST",
    variants: (catalog) => catalog.system.WEEKLY_ACHIEVEMENT_ALMOST,
    facts: z.object({ rate: z.number() }),
    render: (variant, facts, context) => context.copy(variant, { rate: facts.rate }),
  }),
  WEEKLY_ACHIEVEMENT_NEW_BADGE: defineNotificationCopy({
    key: "system.WEEKLY_ACHIEVEMENT_NEW_BADGE",
    variants: (catalog) => catalog.system.WEEKLY_ACHIEVEMENT_NEW_BADGE,
    facts: z.object({ completedCount: z.number() }),
    render: (variant, facts, context) => context.copy(variant, { count: facts.completedCount }),
  }),
  WEEKLY_REPORT: staticCopy("system.WEEKLY_REPORT", (catalog) => catalog.system.WEEKLY_REPORT),
  MONTHLY_REPORT: staticCopy("system.MONTHLY_REPORT", (catalog) => catalog.system.MONTHLY_REPORT),
  AI_SUGGESTION: staticCopy("system.AI_SUGGESTION", (catalog) => catalog.system.AI_SUGGESTION),
  BILLING_ISSUE: staticCopy("system.BILLING_ISSUE", (catalog) => catalog.system.BILLING_ISSUE),
  PREMIUM_GRANT_ENDING: staticCopy(
    "system.PREMIUM_GRANT_ENDING",
    (catalog) => catalog.system.PREMIUM_GRANT_ENDING,
  ),
  VOICE_NOTE_DIGEST_READY: staticCopy(
    "system.VOICE_NOTE_DIGEST_READY",
    (catalog) => catalog.system.VOICE_NOTE_DIGEST_READY,
  ),
  VOICE_NOTE_DIGEST_READY_NO_TODO: staticCopy(
    "system.VOICE_NOTE_DIGEST_READY_NO_TODO",
    (catalog) => catalog.system.VOICE_NOTE_DIGEST_READY_NO_TODO,
  ),
  PREMIUM_TRIAL_ENDING_RENEWING: defineNotificationCopy({
    key: "system.PREMIUM_TRIAL_ENDING_RENEWING",
    variants: (catalog) => catalog.system.PREMIUM_TRIAL_ENDING_RENEWING,
    facts: billingFacts.extend({ planType: z.enum(SUBSCRIPTION_PLAN_TYPES).nullable() }),
    render: (variant, facts, context) =>
      context.copy(variant, {
        day: remainingDays(context, facts.days),
        plan: context.parts.plan[facts.planType ?? "UNKNOWN"],
        date: billingDate(context, facts),
      }),
  }),
  PREMIUM_TRIAL_ENDING_CANCELLED: defineNotificationCopy({
    key: "system.PREMIUM_TRIAL_ENDING_CANCELLED",
    variants: (catalog) => catalog.system.PREMIUM_TRIAL_ENDING_CANCELLED,
    facts: billingFacts,
    render: (variant, facts, context) => {
      const title = trialEndingCancelledTitle(variant, facts.days);
      return context.copy(
        { title, body: variant.body },
        { days: facts.days, date: billingDate(context, facts) },
      );
    },
  }),
  PREMIUM_RENEWAL_UPCOMING: defineNotificationCopy({
    key: "system.PREMIUM_RENEWAL_UPCOMING",
    variants: (catalog) => catalog.system.PREMIUM_RENEWAL_UPCOMING,
    facts: billingFacts,
    render: (variant, facts, context) =>
      context.copy(variant, {
        day: remainingDays(context, facts.days),
        date: billingDate(context, facts),
      }),
  }),
  MARKETING_CONSENT_RECONFIRM: defineNotificationCopy({
    key: "system.MARKETING_CONSENT_RECONFIRM",
    variants: (catalog) => catalog.system.MARKETING_CONSENT_RECONFIRM,
    facts: z.object({ agreedAt: instantFact, timezone: z.string() }),
    render: (variant, facts, context) =>
      context.copy(variant, {
        agreedOn: formatConsentDate(new Date(facts.agreedAt), {
          locale: context.locale,
          timezone: facts.timezone,
        }),
      }),
  }),
  ONBOARDING_DAY0: staticCopy(
    "system.ONBOARDING_DAY0",
    (catalog) => catalog.system.ONBOARDING_DAY0,
  ),
  ONBOARDING_DAY1: staticCopy(
    "system.ONBOARDING_DAY1",
    (catalog) => catalog.system.ONBOARDING_DAY1,
  ),
  ONBOARDING_DAY1_HAS_TODO: staticCopy(
    "system.ONBOARDING_DAY1_HAS_TODO",
    (catalog) => catalog.system.ONBOARDING_DAY1_HAS_TODO,
  ),
  ONBOARDING_DAY2: staticCopy(
    "system.ONBOARDING_DAY2",
    (catalog) => catalog.system.ONBOARDING_DAY2,
  ),
  ONBOARDING_DAY3: staticCopy(
    "system.ONBOARDING_DAY3",
    (catalog) => catalog.system.ONBOARDING_DAY3,
  ),
  ONBOARDING_DAY5: defineNotificationCopy({
    key: "system.ONBOARDING_DAY5",
    variants: (catalog) => catalog.system.ONBOARDING_DAY5,
    facts: z.object({ completedCount: z.number() }),
    render: (variant, { completedCount }, context) =>
      completedCount === 0
        ? context.copy({ title: variant.titleNone, body: variant.bodyNone })
        : context.copy(variant, { count: completedCount }),
  }),
  ONBOARDING_DAY7: defineNotificationCopy({
    key: "system.ONBOARDING_DAY7",
    variants: (catalog) => catalog.system.ONBOARDING_DAY7,
    facts: z.object({ completedCount: z.number() }),
    render: (variant, { completedCount }, context) =>
      context.copy(
        { title: variant.title, body: completedCount === 0 ? variant.bodyNone : variant.body },
        { count: completedCount },
      ),
  }),
  MILESTONE_FIRST_COMPLETE: staticCopy(
    "system.MILESTONE_FIRST_COMPLETE",
    (catalog) => catalog.system.MILESTONE_FIRST_COMPLETE,
  ),
  MILESTONE_10: staticCopy("system.MILESTONE_10", (catalog) => catalog.system.MILESTONE_10),
  MILESTONE_50: staticCopy("system.MILESTONE_50", (catalog) => catalog.system.MILESTONE_50),
  MILESTONE_100: staticCopy("system.MILESTONE_100", (catalog) => catalog.system.MILESTONE_100),
  MILESTONE_STREAK_3: staticCopy(
    "system.MILESTONE_STREAK_3",
    (catalog) => catalog.system.MILESTONE_STREAK_3,
  ),
  MILESTONE_FIRST_FRIEND: staticCopy(
    "system.MILESTONE_FIRST_FRIEND",
    (catalog) => catalog.system.MILESTONE_FIRST_FRIEND,
  ),
};

export const RETENTION_COPY = {
  "D0:d0_no_todo": staticCopy(
    "retention.D0:d0_no_todo",
    (catalog) => catalog.retention["D0:d0_no_todo"],
  ),
  "D1:d1_no_todo": staticCopy(
    "retention.D1:d1_no_todo",
    (catalog) => catalog.retention["D1:d1_no_todo"],
  ),
  "D1:d1_has_todo_no_completion": staticCopy(
    "retention.D1:d1_has_todo_no_completion",
    (catalog) => catalog.retention["D1:d1_has_todo_no_completion"],
  ),
  "D3:d3_restart": staticCopy(
    "retention.D3:d3_restart",
    (catalog) => catalog.retention["D3:d3_restart"],
  ),
  "D7:d7_has_progress": staticCopy(
    "retention.D7:d7_has_progress",
    (catalog) => catalog.retention["D7:d7_has_progress"],
  ),
  "D7:d7_restart": staticCopy(
    "retention.D7:d7_restart",
    (catalog) => catalog.retention["D7:d7_restart"],
  ),
} satisfies Record<keyof NotificationCopyCatalog["retention"], unknown>;

/** 카탈로그 그룹별 템플릿. 키는 `notification.json`의 경로와 같다. */
export const NOTIFICATION_COPY_TEMPLATES = {
  scheduler: SCHEDULER_COPY,
  weather: WEATHER_COPY,
  weatherFallback: WEATHER_FALLBACK_COPY,
  social: SOCIAL_COPY,
  system: SYSTEM_COPY,
  retention: RETENTION_COPY,
};
