import type { SupportedLocale } from "@aido/api/vocabulary";
import { Inject, Injectable } from "@nestjs/common";
import { uniqBy } from "es-toolkit";

import { UserPreferenceReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { resolveDeliveryTimezone } from "#api/shared/domain/time/timezone-name";
import { Timezone } from "#api/shared/domain/time/timezone.vo";

import {
  type NotificationDeliveryPreference,
  UserNotificationSettingsPort,
} from "../../../shared/application/ports/user-notification-settings.port.js";
import {
  type RecipientLocaleOf,
  recipientLocaleOf,
  resolveRecipientLocale,
} from "../../../shared/domain/recipient-locale.domain-service.js";
import type { NotificationRecipientLocaleReaderPort } from "../../application/ports/notification-recipient-locale.reader.port.js";
import type { NotificationRecipientPreferenceReaderPort } from "../../application/ports/notification-recipient-preference.reader.port.js";
import type {
  NotificationRecipientOf,
  NotificationRecipientReaderPort,
  NotificationRecipientReadModel,
} from "../../application/ports/notification-recipient.reader.port.js";

type BatchPreferences = Pick<UserNotificationSettingsPort, "listPreferenceReadModelsByUserIds">;

@Injectable()
export class CachedNotificationRecipientPreferenceAdapter
  implements
    NotificationRecipientPreferenceReaderPort,
    NotificationRecipientLocaleReaderPort,
    NotificationRecipientReaderPort
{
  readonly #userSettings: BatchPreferences;
  readonly #preferenceReader: UserPreferenceReaderPort;

  constructor(
    @Inject(UserNotificationSettingsPort)
    userSettings: BatchPreferences,
    @Inject(UserPreferenceReaderPort)
    preferenceReader: UserPreferenceReaderPort,
  ) {
    this.#userSettings = userSettings;
    this.#preferenceReader = preferenceReader;
  }

  async getPreference(userId: UserId): Promise<NotificationDeliveryPreference> {
    const preference = await this.#preferenceReader.read(userId);
    return {
      ...preference,
      locale: resolveRecipientLocale({
        storedLocale: preference.locale ?? null,
        lastRequestLocale: null,
      }),
    };
  }

  async getLocale(userId: UserId): Promise<SupportedLocale> {
    const preference = await this.#preferenceReader.read(userId);
    // 마지막 요청 언어는 아직 어디에도 저장하지 않는다
    return resolveRecipientLocale({
      storedLocale: preference.locale ?? null,
      lastRequestLocale: null,
    });
  }

  async getLocales(userIds: readonly UserId[]): Promise<RecipientLocaleOf> {
    const preferences = await this.#listPreferences(userIds);
    return recipientLocaleOf(
      new Map(preferences.map((preference) => [preference.userId.value, preference.locale])),
    );
  }

  async getRecipientLookup(userIds: readonly UserId[]): Promise<NotificationRecipientOf> {
    const preferences = await this.#listPreferences(userIds);
    const recipients = new Map(
      preferences.map((preference) => [preference.userId.value, toRecipient(preference)]),
    );
    const fallback = toRecipient(null);
    return (userId) => recipients.get(userId.value) ?? fallback;
  }

  async #listPreferences(userIds: readonly UserId[]) {
    if (userIds.length === 0) {
      return [];
    }
    return this.#userSettings.listPreferenceReadModelsByUserIds(
      uniqBy(userIds, (userId) => userId.value),
    );
  }
}

function toRecipient(
  preference: NotificationDeliveryPreference | null,
): NotificationRecipientReadModel {
  return {
    locale: resolveRecipientLocale({
      storedLocale: preference?.locale ?? null,
      lastRequestLocale: null,
    }),
    timezone: Timezone.reconstitute(resolveDeliveryTimezone(preference?.timezone)),
  };
}
