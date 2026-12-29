import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, not, or, type SQL } from "drizzle-orm";

import { userWeatherPreference } from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import { userRecipients } from "#api/modules/identity/users/identity-users-persistence.public";
import {
  hasUserLocation,
  userCoordinates,
} from "#api/modules/weather/user-locations/weather-user-locations-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import type { RecipientPage } from "#api/shared/application/recipient-page";

import type {
  WeatherReminderParams,
  WeatherReminderReaderPort,
} from "../../application/ports/weather-reminder.reader.port.js";
import type {
  WeatherFallbackUserReadModel,
  WeatherReminderUserReadModel,
} from "../../application/read-models/scheduler.read-model.js";
import { afterRecipient, lastUsedWithin } from "./scheduler.query-fragment.js";

type WeatherPreference = ReturnType<typeof userWeatherPreference>;

// 아침·저녁 날씨 알림의 켜짐·시각 칸
const WEATHER_SLOTS = {
  morning: (preference: WeatherPreference) => ({
    enabled: preference.weatherMorningEnabled,
    hour: preference.weatherMorningHour,
    minute: preference.weatherMorningMinute,
  }),
  evening: (preference: WeatherPreference) => ({
    enabled: preference.weatherEveningEnabled,
    hour: preference.weatherEveningHour,
    minute: preference.weatherEveningMinute,
  }),
} as const;

type WeatherSlot = keyof typeof WEATHER_SLOTS;

@Injectable()
export class DrizzleWeatherReminderReader implements WeatherReminderReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  listWeatherMorningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]> {
    return this.#usersWithLocation(params, page, "morning");
  }

  listWeatherMorningFallbackUsers(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]> {
    return this.#fallbackUsers(params, page, "morning");
  }

  listWeatherEveningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]> {
    return this.#usersWithLocation(params, page, "evening");
  }

  listWeatherEveningFallbackUsers(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]> {
    return this.#fallbackUsers(params, page, "evening");
  }

  async #usersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
    slot: WeatherSlot,
  ): Promise<WeatherReminderUserReadModel[]> {
    if (params.times.length === 0) {
      return [];
    }
    const recipients = userRecipients();
    const preference = userWeatherPreference();
    const coordinates = userCoordinates();
    const rows = await this.#db
      .select({
        id: recipients.userId,
        lastActiveAt: recipients.lastActiveAt,
        createdAt: recipients.createdAt,
        timezone: preference.timezone,
        locale: preference.locale,
        timeFormat: preference.timeFormat,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      })
      .from(recipients.table)
      .innerJoin(preference, eq(preference.userId, recipients.userId))
      .innerJoin(coordinates, eq(coordinates.userId, recipients.userId))
      .where(
        and(
          afterRecipient(recipients.userId, page),
          this.#recipientCondition(params, slot, preference),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
    return rows.map(({ locale, timeFormat, latitude, longitude, ...row }) => ({
      ...row,
      preference: { locale, timeFormat },
      location: { latitude, longitude },
    }));
  }

  async #fallbackUsers(
    params: WeatherReminderParams,
    page: RecipientPage,
    slot: WeatherSlot,
  ): Promise<WeatherFallbackUserReadModel[]> {
    if (params.times.length === 0) {
      return [];
    }
    const recipients = userRecipients();
    const preference = userWeatherPreference();
    const rows = await this.#db
      .select({
        id: recipients.userId,
        lastActiveAt: recipients.lastActiveAt,
        createdAt: recipients.createdAt,
        timezone: preference.timezone,
        locale: preference.locale,
      })
      .from(recipients.table)
      .innerJoin(preference, eq(preference.userId, recipients.userId))
      .where(
        and(
          afterRecipient(recipients.userId, page),
          this.#recipientCondition(params, slot, preference),
          not(hasUserLocation(recipients.userId)),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
    return rows.map(({ locale, ...row }) => ({ ...row, preference: { locale } }));
  }

  #recipientCondition(
    params: WeatherReminderParams,
    slot: WeatherSlot,
    preference: WeatherPreference,
  ): SQL | undefined {
    const recipients = userRecipients();
    const columns = WEATHER_SLOTS[slot](preference);
    return and(
      params.userId == null ? undefined : eq(recipients.userId, params.userId.value),
      recipients.active,
      eq(columns.enabled, true),
      lastUsedWithin(recipients, params.lastUse),
      inArray(preference.timezone, [...params.timezones]),
      or(
        ...params.times.map(({ hour, minute }) =>
          and(eq(columns.hour, hour), eq(columns.minute, minute)),
        ),
      ),
    );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
