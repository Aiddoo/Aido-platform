import { pick } from "es-toolkit";

import type { StreakState } from "../../domain/streak.vo.js";
import {
  DEFAULT_USER_PREFERENCE_SETTINGS,
  type UserPreferenceSettings,
} from "../../domain/user-preference.aggregate.js";

/** 설정 행 한 줄. 다른 Context가 발송 판단에 읽는다 */
export type UserPreferenceReadModel = UserPreferenceSettings &
  StreakState & { readonly userId: string };

export type PreferenceReadModel = Omit<UserPreferenceSettings, "locale">;
export type PreferenceSettingsReadModel = PreferenceReadModel & { locale?: string };

export const REMINDER_TIME_FIELDS = [
  "morningReminderHour",
  "morningReminderMinute",
  "eveningReminderHour",
  "eveningReminderMinute",
] as const;

export const APP_PREFERENCE_FIELDS = [
  "pushEnabled",
  "nightPushEnabled",
  "timezone",
  ...REMINDER_TIME_FIELDS,
  "timeFormat",
  "weatherMorningEnabled",
  "weatherMorningHour",
  "weatherMorningMinute",
  "weatherEveningEnabled",
  "weatherEveningHour",
  "weatherEveningMinute",
  "aiPushEnabled",
] as const satisfies readonly (keyof PreferenceReadModel)[];

export function toUpdatedPreferenceReadModel(
  record: PreferenceSettingsReadModel,
): PreferenceReadModel {
  return pick(record, APP_PREFERENCE_FIELDS);
}

export function toPreferenceReadModel(
  snapshot: PreferenceSettingsReadModel,
  canCustomizeReminder: boolean,
): PreferenceReadModel {
  const settings = toUpdatedPreferenceReadModel(snapshot);
  return canCustomizeReminder
    ? settings
    : { ...settings, ...pick(DEFAULT_USER_PREFERENCE_SETTINGS, REMINDER_TIME_FIELDS) };
}

export function toPreferenceSettingsReadModel(
  record: UserPreferenceSettings | null,
): PreferenceSettingsReadModel {
  if (record == null) {
    return { ...DEFAULT_USER_PREFERENCE_SETTINGS };
  }
  return { ...toUpdatedPreferenceReadModel(record), locale: record.locale };
}
