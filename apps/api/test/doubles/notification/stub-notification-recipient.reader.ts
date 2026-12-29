import type { SupportedLocale } from "@aido/api/vocabulary";

import type {
  NotificationRecipientOf,
  NotificationRecipientReaderPort,
} from "#api/modules/notification/push-dispatches/application/ports/notification-recipient.reader.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { Timezone } from "#api/shared/domain/time/timezone.vo";

interface RecipientSetting {
  readonly locale?: SupportedLocale;
  readonly timezone?: string;
}

export class StubNotificationRecipientReader implements NotificationRecipientReaderPort {
  readonly #settings: ReadonlyMap<string, RecipientSetting>;

  constructor(settings: Readonly<Record<string, RecipientSetting>> = {}) {
    this.#settings = new Map(Object.entries(settings));
  }

  async getRecipientLookup(userIds: readonly UserId[]): Promise<NotificationRecipientOf> {
    const recipients = new Set(userIds.map((userId) => userId.value));
    return (userId) => {
      if (!recipients.has(userId.value)) {
        throw new Error("조회한 명단에 없는 수신자입니다.");
      }
      const setting = this.#settings.get(userId.value);
      return {
        locale: setting?.locale ?? "ko",
        timezone: Timezone.reconstitute(setting?.timezone ?? "Asia/Seoul"),
      };
    };
  }
}
