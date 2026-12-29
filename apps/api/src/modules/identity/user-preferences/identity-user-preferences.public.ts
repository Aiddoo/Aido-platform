import type { UserSettingsCachePort } from "./application/ports/user-settings-cache.port.js";
export { UserSettingsCachePort } from "./application/ports/user-settings-cache.port.js";
export type UserPreferenceCacheInvalidatorPort = Pick<
  UserSettingsCachePort,
  "invalidateUserPreference"
>;
export { AiDataSharingConsentReaderPort } from "./application/ports/ai-data-sharing-consent.reader.port.js";
export { AiDataSharingConsent } from "./domain/ai-data-sharing-consent.entity.js";
export { UserPreferenceReaderPort } from "./application/ports/user-preference.reader.port.js";
export type { PreferenceSettingsReadModel } from "./application/read-models/preference.read-model.js";
export type { UserConsentReadModel } from "./application/read-models/consent.read-model.js";
export type { UserPreferenceReadModel } from "./application/read-models/preference.read-model.js";
export {
  UserNotificationSettingsAccessPort,
  UserSettingsProvisionerPort,
  UserStreakAccessPort,
  UserTimezoneReaderPort,
} from "./application/ports/user-settings-access.port.js";
export { computeEffectiveStreak } from "./domain/effective-streak.domain-service.js";
export {
  marketingAgreedSince,
  marketingReconfirmCutoff,
} from "./domain/marketing-consent.domain-service.js";
