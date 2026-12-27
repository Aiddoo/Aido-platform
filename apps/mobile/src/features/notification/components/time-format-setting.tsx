import { PreferencePolicy } from '@src/features/identity/preference/domains/preference.model';
import { useUpdatePreferenceMutationOptions } from '@src/features/identity/preference/queries/preference.mutations';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTranslation } from '@src/shared/i18n';
import { SettingsListGroup } from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

type TimeFormatSettingProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 섹션 이름(`label`) 같은 바깥 구성은 화면이 원본 SettingsListGroup props로 넘긴다 */
export function TimeFormatSetting(props: TimeFormatSettingProps) {
  const { t } = useTranslation('notification');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const updatePreference = useMutation(
    useUpdatePreferenceMutationOptions({ toggle: 'timeFormat' }),
  );

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle
        label={t('settings.timeFormat24')}
        isSelected={PreferencePolicy.uses24HourClock(preference)}
        onSelectedChange={(isEnabled) =>
          updatePreference.mutate({
            timeFormat: isEnabled ? 'TWENTY_FOUR_HOUR' : 'TWELVE_HOUR',
          })
        }
      />
    </SettingsListGroup>
  );
}

function TimeFormatSettingLoading(props: TimeFormatSettingProps) {
  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle.Loading />
    </SettingsListGroup>
  );
}
TimeFormatSetting.Loading = TimeFormatSettingLoading;
