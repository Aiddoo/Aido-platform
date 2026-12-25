import type { SupportedLocale } from "@aido/api/vocabulary";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationMessage,
  NotificationVariantContext,
} from "../../shared/application/messages/notification-copy-catalog.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../shared/domain/notification-campaign.constants.js";
import type {
  CreateNotificationData,
  NotificationAction,
} from "../../shared/domain/notification-draft.constants.js";
import { resolveRecipientLocale } from "../../shared/domain/recipient-locale.domain-service.js";
import type { TimezoneContext } from "../domain/local-clock.domain-service.js";
import { RECIPIENT_ACTIVITY_MAX_DAYS } from "../domain/recipient-activity.constants.js";
import {
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "../domain/recipient-activity.domain-service.js";
import type { WeatherReminderParams } from "./ports/weather-reminder.reader.port.js";
import type { WeatherReminderUserReadModel } from "./read-models/scheduler.read-model.js";

export type WeatherNotificationType = "WEATHER_MORNING" | "WEATHER_EVENING";

interface WeatherReminderRecipient {
  readonly id: string;
  readonly preference: { readonly locale: string } | null;
}

/** 날씨를 받을 사람은 30일까지, 위치 안내를 받을 사람은 쉬는 중이 되기 전까지만 읽는다 */
export function weatherReminderParamsOf(
  timezoneContext: TimezoneContext,
  audience: "located" | "unlocated",
): WeatherReminderParams | null {
  const { timezones, reminderTimes, userId, today } = timezoneContext;
  const lastUse = lastUseRangeWithin(timezones, today, {
    min: 0,
    max:
      audience === "located"
        ? RECIPIENT_ACTIVITY_MAX_DAYS.WEATHER_AFTER_LAST_USE
        : RECIPIENT_ACTIVITY_MAX_DAYS.FADING_AFTER_LAST_USE,
  });
  return lastUse == null
    ? null
    : {
        timezones,
        times: reminderTimes,
        lastUse,
        userId: userId == null ? undefined : UserId.reconstitute(userId),
      };
}

export function weatherRecipientLocale(user: WeatherReminderRecipient): SupportedLocale {
  return resolveRecipientLocale({
    storedLocale: user.preference?.locale ?? null,
    lastRequestLocale: null,
  });
}

export function weatherVariantContext(
  type: WeatherNotificationType,
  userId: string,
  today: Temporal.PlainDate,
): NotificationVariantContext {
  return {
    campaignKey: SCHEDULER_CAMPAIGN_KEY[type],
    recipientId: userId,
    occurrenceKey: today.toString(),
  };
}

export type LocatedWeatherReminderUser = WeatherReminderUserReadModel & {
  readonly location: NonNullable<WeatherReminderUserReadModel["location"]>;
};

/**
 * 날씨를 받을 사람. 앱을 30일 넘게 쓰지 않았으면 뺀다.
 * 1.14.0부터 해외 위치도 저장되며 v2 리포트는 격자 없이 좌표로 읽으므로 위치만 있으면 대상이다.
 */
export function weatherRecipientsOf(
  rows: readonly WeatherReminderUserReadModel[],
  today: Temporal.PlainDate,
): LocatedWeatherReminderUser[] {
  return rows.flatMap(({ location, ...user }) => {
    const { daysSinceLastUse } = recipientActivityStatusOf(user, today);
    return location == null || daysSinceLastUse > RECIPIENT_ACTIVITY_MAX_DAYS.WEATHER_AFTER_LAST_USE
      ? []
      : [{ ...user, location }];
  });
}

export function buildWeatherNotification(input: {
  readonly userId: string;
  readonly type: WeatherNotificationType;
  readonly message: NotificationMessage;
  readonly action: NotificationAction | null;
  readonly today: Temporal.PlainDate;
}): CreateNotificationData {
  const { userId, type, message, action, today } = input;
  return {
    userId,
    type,
    purpose: "SCHEDULED_SERVICE",
    campaignKey: SCHEDULER_CAMPAIGN_KEY[type],
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    ...(action != null && { action }),
    notificationDate: today,
  };
}
