import type { AppEventParams } from '@src/shared/analytics/schemas/analytics-event.schema';

import type { PreferenceChange } from '../schemas/preference-request.schema';

type SettingsChanged = AppEventParams<'settings_changed'>;

function createSettingReader<Name extends keyof PreferenceChange>(setting: Name) {
  return (change: PreferenceChange) => {
    const value = change[setting];
    return value == null ? null : ({ setting, value: `${value}` } as const);
  };
}

// 서버가 새 칸을 받더라도 GA에 보낼지는 따로 결정한다. 시간대 원문은 보내지 않는다.
const PREFERENCE_READERS = {
  pushEnabled: createSettingReader('pushEnabled'),
  nightPushEnabled: createSettingReader('nightPushEnabled'),
  morningReminderHour: createSettingReader('morningReminderHour'),
  morningReminderMinute: createSettingReader('morningReminderMinute'),
  eveningReminderHour: createSettingReader('eveningReminderHour'),
  eveningReminderMinute: createSettingReader('eveningReminderMinute'),
  timeFormat: createSettingReader('timeFormat'),
  weatherMorningEnabled: createSettingReader('weatherMorningEnabled'),
  weatherMorningHour: createSettingReader('weatherMorningHour'),
  weatherMorningMinute: createSettingReader('weatherMorningMinute'),
  weatherEveningEnabled: createSettingReader('weatherEveningEnabled'),
  weatherEveningHour: createSettingReader('weatherEveningHour'),
  weatherEveningMinute: createSettingReader('weatherEveningMinute'),
  aiPushEnabled: createSettingReader('aiPushEnabled'),
} satisfies {
  [Name in keyof PreferenceChange]-?: (
    change: PreferenceChange,
  ) => (SettingsChanged & { setting: Name }) | null;
};

export function toPreferenceMetrics(change: PreferenceChange): SettingsChanged[] {
  return Object.values(PREFERENCE_READERS).flatMap((read) => {
    const metric = read(change);
    return metric == null ? [] : [metric];
  });
}
