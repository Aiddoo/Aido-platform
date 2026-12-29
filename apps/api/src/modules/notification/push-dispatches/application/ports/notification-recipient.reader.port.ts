import type { SupportedLocale } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import type { Timezone } from "#api/shared/domain/time/timezone.vo";

export interface NotificationRecipientReadModel {
  readonly locale: SupportedLocale;
  readonly timezone: Timezone;
}

export type NotificationRecipientOf = (userId: UserId) => NotificationRecipientReadModel;

export abstract class NotificationRecipientReaderPort {
  abstract getRecipientLookup(userIds: readonly UserId[]): Promise<NotificationRecipientOf>;
}
