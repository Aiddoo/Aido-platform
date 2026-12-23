import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { resolveDeliveryTimezone } from "#api/shared/domain/time/timezone-name";
import { Timezone } from "#api/shared/domain/time/timezone.vo";

import type { UserNotificationSettingsPort } from "../../../shared/application/ports/user-notification-settings.port.js";
import {
  isWithinQuietHours,
  PUSH_QUIET_HOURS_WINDOW,
} from "../../../shared/domain/quiet-hours.domain-service.js";
import type { PushQuietHoursReaderPort } from "../../application/ports/push-quiet-hours.reader.port.js";

interface PushQuietHoursReaderAdapterDependencies {
  readonly userSettings: Pick<UserNotificationSettingsPort, "listPreferenceReadModelsByUserIds">;
}

// 발송 경로와 같은 배송 시간대 해석과 야간 판정으로 사용자를 한 번에 고른다
export class PushQuietHoursReaderAdapter implements PushQuietHoursReaderPort {
  readonly #dependencies: PushQuietHoursReaderAdapterDependencies;

  constructor(dependencies: PushQuietHoursReaderAdapterDependencies) {
    this.#dependencies = dependencies;
  }

  async listUsersInQuietHours(
    users: readonly UserId[],
    instant: Temporal.Instant,
  ): Promise<ReadonlySet<string>> {
    if (users.length === 0) {
      return new Set();
    }

    const userIds = users.map((user) => user.value);
    const preferences =
      await this.#dependencies.userSettings.listPreferenceReadModelsByUserIds(users);
    const timezones = new Map(
      preferences.map((preference) => [preference.userId.value, preference.timezone]),
    );
    return new Set(
      userIds.filter((userId) =>
        isWithinQuietHours({
          instant,
          timezone: Timezone.reconstitute(resolveDeliveryTimezone(timezones.get(userId))),
          window: PUSH_QUIET_HOURS_WINDOW,
        }),
      ),
    );
  }
}
