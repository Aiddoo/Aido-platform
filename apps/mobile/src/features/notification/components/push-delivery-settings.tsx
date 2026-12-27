import { NIGHT_TIME_CONFIG } from '@aido/api/vocabulary';
import { useUpdatePreferenceMutationOptions } from '@src/features/identity/preference/queries/preference.mutations';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { formatHourLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import { BellDuoIcon, MoonDuoIcon, ReportDuoIcon, SettingsListGroup } from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { useRequestPushPermissionMutationOptions } from '../queries/push-permission.mutations';

type PushDeliverySettingsProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

export function PushDeliverySettings(props: PushDeliverySettingsProps) {
  const { t } = useTranslation(['notification', 'auth']);
  const dateFormatContext = useDateFormatContext();
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const updatePushEnabled = useMutation(
    useUpdatePreferenceMutationOptions({ toggle: 'pushEnabled' }),
  );
  const updateNightPush = useMutation(
    useUpdatePreferenceMutationOptions({ toggle: 'nightPushEnabled' }),
  );
  const updateAiPush = useMutation(useUpdatePreferenceMutationOptions({ toggle: 'aiPushEnabled' }));
  const requestPushPermission = useMutation(useRequestPushPermissionMutationOptions());

  const handlePushEnabledChange = (enabled: boolean) =>
    updatePushEnabled.mutate(
      { pushEnabled: enabled },
      {
        onSuccess: () => {
          if (enabled) {
            requestPushPermission.mutate({ source: 'settings' });
          }
        },
      },
    );

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle
        icon={<SettingsListGroup.Icon Icon={BellDuoIcon} />}
        label={t('settings.pushLabel')}
        description={t('settings.pushDescription')}
        isSelected={preference.pushEnabled}
        onSelectedChange={handlePushEnabledChange}
        // 시스템 권한 창이 닫힐 때까지 다시 누를 수 없다
        isDisabled={requestPushPermission.isPending}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Toggle
        icon={<SettingsListGroup.Icon Icon={MoonDuoIcon} />}
        label={t('settings.nightPushLabel')}
        description={
          preference.pushEnabled
            ? t('settings.nightPushDescription', {
                start: formatHourLabel(
                  NIGHT_TIME_CONFIG.START_HOUR,
                  preference.timeFormat,
                  dateFormatContext,
                ),
                end: formatHourLabel(
                  NIGHT_TIME_CONFIG.END_HOUR,
                  preference.timeFormat,
                  dateFormatContext,
                ),
              })
            : t('auth:preference.enablePushFirst')
        }
        isSelected={preference.nightPushEnabled}
        onSelectedChange={(enabled) => updateNightPush.mutate({ nightPushEnabled: enabled })}
        isDisabled={!preference.pushEnabled}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Toggle
        icon={<SettingsListGroup.Icon Icon={ReportDuoIcon} />}
        label={t('settings.aiPushLabel')}
        description={
          preference.pushEnabled
            ? t('settings.aiPushDescription')
            : t('auth:preference.enablePushFirst')
        }
        isSelected={preference.aiPushEnabled}
        onSelectedChange={(enabled) => updateAiPush.mutate({ aiPushEnabled: enabled })}
        isDisabled={!preference.pushEnabled}
      />
    </SettingsListGroup>
  );
}

function PushDeliverySettingsLoading(props: PushDeliverySettingsProps) {
  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle.Loading hasDescription />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Toggle.Loading hasDescription />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Toggle.Loading hasDescription />
    </SettingsListGroup>
  );
}
PushDeliverySettings.Loading = PushDeliverySettingsLoading;
