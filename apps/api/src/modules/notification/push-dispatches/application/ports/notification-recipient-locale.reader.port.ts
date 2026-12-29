import type { SupportedLocale } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { RecipientLocaleOf } from "../../../shared/domain/recipient-locale.domain-service.js";

export abstract class NotificationRecipientLocaleReaderPort {
  abstract getLocale(userId: UserId): Promise<SupportedLocale>;
  abstract getLocales(userIds: readonly UserId[]): Promise<RecipientLocaleOf>;
}
