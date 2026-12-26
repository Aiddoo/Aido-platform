import { PreferencePolicy } from '@src/features/identity/preference/domains/preference.model';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { formatTimeOfDay } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  BellDuoIcon,
  ReminderDuoIcon,
  SettingsListGroup,
  TextSkeleton,
  WeatherDuoIcon,
} from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';

import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { PushStatusValue } from './push-status-value';

type SettingsSectionProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 섹션 이름(`label`) 같은 바깥 구성은 화면이 원본 SettingsListGroup props로 넘긴다 */
export function NotificationSettingsLinks(props: SettingsSectionProps) {
  const { t } = useTranslation('notification');
  const router = useRouter();
  const push = useSingleTap(router.push);
  const dateFormatContext = useDateFormatContext();

  // 푸시 값(PushStatusValue)이 읽을 권한도 같은 경계에서 받아 값만 늦게 뜨지 않는다
  const [{ data: preference }] = useSuspenseQueries({
    queries: [useGetPreferenceQueryOptions(), useGetPushPermissionQueryOptions()],
  });

  const reminderTimes = [
    { hour: preference.morningReminderHour, minute: preference.morningReminderMinute },
    { hour: preference.eveningReminderHour, minute: preference.eveningReminderMinute },
  ]
    // 큰 글꼴에서 "오후"와 "7:00"이 갈라지지 않고 두 시간 사이에서만 줄이 바뀐다
    .map((time) =>
      formatTimeOfDay(time, preference.timeFormat, dateFormatContext).replaceAll(' ', '\u00A0'),
    )
    .join(' / ');

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={BellDuoIcon} />}
        label={t('settings.pushLabel')}
        value={<PushStatusValue />}
        onPress={() => push('/settings/notifications/push')}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={ReminderDuoIcon} />}
        label={t('settings.reminderLabel')}
        value={<SettingsListGroup.Value>{reminderTimes}</SettingsListGroup.Value>}
        onPress={() => push('/settings/notifications/reminder')}
        isDisabled={!preference.pushEnabled}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={WeatherDuoIcon} />}
        label={t('settings.weatherLabel')}
        value={
          <SettingsListGroup.Value>
            {PreferencePolicy.isWeatherEnabled(preference) ? t('settings.on') : t('settings.off')}
          </SettingsListGroup.Value>
        }
        onPress={() => push('/settings/notifications/weather')}
        isDisabled={!preference.pushEnabled}
      />
    </SettingsListGroup>
  );
}

/** 아이콘과 이름은 받기 전에도 같은 자리에 그려 값만 채워진다 */
function NotificationSettingsLinksLoading(props: SettingsSectionProps) {
  const { t } = useTranslation('notification');

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={BellDuoIcon} />}
        label={t('settings.pushLabel')}
        value={<TextSkeleton size="b3" className="w-12" />}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={ReminderDuoIcon} />}
        label={t('settings.reminderLabel')}
        value={<TextSkeleton size="b3" className="w-24" />}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={WeatherDuoIcon} />}
        label={t('settings.weatherLabel')}
        value={<TextSkeleton size="b3" className="w-12" />}
      />
    </SettingsListGroup>
  );
}
NotificationSettingsLinks.Loading = NotificationSettingsLinksLoading;
