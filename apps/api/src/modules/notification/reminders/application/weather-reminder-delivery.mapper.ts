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
import type { WeatherReminderParams } from "./ports/weather-reminder.reader.port.js";
import type { WeatherReminderUserReadModel } from "./read-models/scheduler.read-model.js";

export type WeatherNotificationType = "WEATHER_MORNING" | "WEATHER_EVENING";

interface WeatherReminderRecipient {
  readonly id: string;
  readonly preference: { readonly locale: string } | null;
}

export function weatherReminderParamsOf(timezoneContext: TimezoneContext): WeatherReminderParams {
  const { timezones, reminderTimes, userId } = timezoneContext;
  return {
    timezones,
    times: reminderTimes,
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

/** 1.14.0부터 해외 위치도 저장되며 v2 리포트는 격자 없이 좌표로 읽으므로 위치만 있으면 대상이다. */
export function withWeatherLocation(
  rows: readonly WeatherReminderUserReadModel[],
): LocatedWeatherReminderUser[] {
  return rows.flatMap(({ location, ...user }) => (location == null ? [] : [{ ...user, location }]));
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
