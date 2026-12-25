import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PreferenceSettingsReadModel } from "../read-models/preference.read-model.js";

export abstract class UserSettingsCachePort {
  abstract wrapUserPreference(
    userId: UserId,
    factory: () => Promise<PreferenceSettingsReadModel>,
  ): Promise<PreferenceSettingsReadModel>;

  abstract invalidateUserPreference(userId: UserId): Promise<void>;
}
