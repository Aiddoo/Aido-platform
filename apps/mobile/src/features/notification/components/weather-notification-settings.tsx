import {
  type Preference,
  PreferencePolicy,
} from '@src/features/identity/preference/domains/preference.model';
import { useUpdatePreferenceMutationOptions } from '@src/features/identity/preference/queries/preference.mutations';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import type { TimeOfDay } from '@src/shared/date/time-of-day';
import { useTranslation } from '@src/shared/i18n';
import { SettingsListGroup, WeatherDuoIcon } from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { SETTINGS_TIME_RANGE } from '../constants/notification.constants';
import { SettingsTimeInput } from './settings-time-input';

const WEATHER_TIME = {
  morning: {
    range: SETTINGS_TIME_RANGE.weather,
    read: (preference: Preference): TimeOfDay => ({
      hour: preference.weatherMorningHour,
      minute: preference.weatherMorningMinute,
    }),
    toInput: ({ hour, minute }: TimeOfDay) => ({
      weatherMorningHour: hour,
      weatherMorningMinute: minute,
    }),
  },
  evening: {
    range: SETTINGS_TIME_RANGE.weather,
    read: (preference: Preference): TimeOfDay => ({
      hour: preference.weatherEveningHour,
      minute: preference.weatherEveningMinute,
    }),
    toInput: ({ hour, minute }: TimeOfDay) => ({
      weatherEveningHour: hour,
      weatherEveningMinute: minute,
    }),
  },
} as const;

interface WeatherTimeInputProps extends Omit<
  ComponentProps<typeof SettingsTimeInput>,
  'value' | 'onChange' | 'minimumTime' | 'maximumTime' | 'timeFormat' | 'isDisabled'
> {
  period: keyof typeof WEATHER_TIME;
}

type WeatherNotificationSettingsProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 켜고 끄기와 오늘·내일 날씨를 받을 두 시각. 합친 알림 설정과 날씨 화면의 종 버튼이 함께 쓴다 */
export function WeatherNotificationSettings(props: WeatherNotificationSettingsProps) {
  const { t } = useTranslation('notification');

  return (
    <SettingsListGroup {...props}>
      <WeatherToggle />
      <SettingsListGroup.Separator />
      <WeatherTimeInput
        label={t('settings.weatherMorningLabel')}
        description={t('settings.weatherMorningDescription')}
        period="morning"
      />
      <SettingsListGroup.Separator />
      <WeatherTimeInput
        label={t('settings.weatherEveningLabel')}
        description={t('settings.weatherEveningDescription')}
        period="evening"
      />
    </SettingsListGroup>
  );
}

function WeatherToggle() {
  const { t } = useTranslation(['notification', 'auth']);
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const updatePreference = useMutation(
    useUpdatePreferenceMutationOptions({ toggle: 'weatherEnabled' }),
  );

  return (
    <SettingsListGroup.Toggle
      icon={<SettingsListGroup.Icon Icon={WeatherDuoIcon} />}
      label={t('settings.weatherLabel')}
      description={
        preference.pushEnabled
          ? t('settings.weatherDescription')
          : t('auth:preference.enablePushFirst')
      }
      isSelected={PreferencePolicy.isWeatherEnabled(preference)}
      onSelectedChange={(enabled) =>
        updatePreference.mutate({
          weatherMorningEnabled: enabled,
          weatherEveningEnabled: enabled,
          trackAs: { setting: 'weatherEnabled', value: enabled },
        })
      }
      isDisabled={!preference.pushEnabled}
    />
  );
}

function WeatherTimeInput({ period, ...props }: WeatherTimeInputProps) {
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const updatePreference = useMutation(useUpdatePreferenceMutationOptions());
  const time = WEATHER_TIME[period];

  return (
    <SettingsTimeInput
      {...props}
      value={time.read(preference)}
      onChange={(value) => updatePreference.mutate(time.toInput(value))}
      {...time.range}
      timeFormat={preference.timeFormat}
      isDisabled={!PreferencePolicy.canDeliverWeather(preference) || updatePreference.isPending}
    />
  );
}

function WeatherNotificationSettingsLoading(props: WeatherNotificationSettingsProps) {
  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle.Loading hasDescription />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item.Loading descriptionLines={1} hasValue />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item.Loading descriptionLines={1} hasValue />
    </SettingsListGroup>
  );
}
WeatherNotificationSettings.Loading = WeatherNotificationSettingsLoading;
