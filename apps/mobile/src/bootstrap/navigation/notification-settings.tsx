import { MarketingConsentSettings } from '@src/features/identity/consent/components/marketing-consent-settings';
import { MarketingPushDescription } from '@src/features/notification/components/marketing-push-description';
import { PushDeliverySettings } from '@src/features/notification/components/push-delivery-settings';
import { PushPermissionSettings } from '@src/features/notification/components/push-permission-settings';
import { ReminderTimeInput } from '@src/features/notification/components/reminder-time-input';
import { TimeFormatSetting } from '@src/features/notification/components/time-format-setting';
import { WeatherNotificationSettings } from '@src/features/notification/components/weather-notification-settings';
import { PushPermissionPolicy } from '@src/features/notification/domains/push-permission.model';
import { useGetPushPermissionQueryOptions } from '@src/features/notification/queries/push-permission.queries';
import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorBoundary,
  SettingsListGroup,
  SettingsScreenLayout,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { type ReactNode, Suspense } from 'react';

/** 알림 설정 한 화면. 예전에 나뉘어 있던 푸시·리마인드·날씨 주소도 이 화면을 연다(출시한 앱의 푸시와 딥링크가 쓴다) */
export function NotificationSettings() {
  const { t } = useTranslation('notification');

  return (
    <>
      <Stack.Screen options={{ title: t('titles.settings') }} />

      <SettingsScreenLayout>
        <QueryErrorBoundary fallback={PushPermissionSettings.Error}>
          <Suspense fallback={<PushPermissionSettings.Loading />}>
            <PushPermissionSettings />
          </Suspense>
        </QueryErrorBoundary>

        {/* 모두 같은 설정 응답을 읽어 경계도 하나다. 못 받으면 다시 시도도 하나만 보인다 */}
        <QueryErrorBoundary fallback={SettingsListGroup.Error}>
          <Suspense fallback={<NotificationSettings.Loading />}>
            <PushReachGroup>
              <PushDeliverySettings label={t('settings.sections.app')} />

              <SettingsListGroup label={t('settings.reminderLabel')}>
                <ReminderTimeInput
                  label={t('settings.reminderMorningLabel')}
                  description={t('settings.reminderMorningDescription')}
                  period="morning"
                />
                <SettingsListGroup.Separator />
                <ReminderTimeInput
                  label={t('settings.reminderEveningLabel')}
                  description={t('settings.reminderEveningDescription')}
                  period="evening"
                />
              </SettingsListGroup>

              <WeatherNotificationSettings />
            </PushReachGroup>

            <TimeFormatSetting />
          </Suspense>
        </QueryErrorBoundary>

        {/* 마케팅 수신 동의(일반 + 광고성 푸시)는 발송 설정이 아니라 수신 동의(consent)라 별도 카드로 분리 */}
        <QueryErrorBoundary fallback={MarketingConsentSettings.Error}>
          <Suspense
            fallback={<MarketingConsentSettings.Loading label={t('settings.sections.marketing')} />}
          >
            <MarketingConsentSettings
              label={t('settings.sections.marketing')}
              marketingPushDescription={<MarketingPushDescription />}
            />
          </Suspense>
        </QueryErrorBoundary>
      </SettingsScreenLayout>
    </>
  );
}

/** 기기 알림이 꺼져 있으면 설정은 바꿀 수 있지만 알림이 닿지 않는다는 뜻으로 흐리게 둔다 */
function PushReachGroup({ children }: { children: ReactNode }) {
  const { data: permission } = useSuspenseQuery(useGetPushPermissionQueryOptions());

  return (
    <VStack
      gap={12}
      className={cn(!PushPermissionPolicy.isPushDeliverable(permission) && 'opacity-50')}
    >
      {children}
    </VStack>
  );
}

function NotificationSettingsLoading() {
  const { t } = useTranslation('notification');

  return (
    <>
      <PushDeliverySettings.Loading label={t('settings.sections.app')} />
      <SettingsListGroup label={t('settings.reminderLabel')}>
        <SettingsListGroup.Item.Loading descriptionLines={1} hasValue />
        <SettingsListGroup.Separator />
        <SettingsListGroup.Item.Loading descriptionLines={1} hasValue />
      </SettingsListGroup>
      <WeatherNotificationSettings.Loading />
      <TimeFormatSetting.Loading />
    </>
  );
}
NotificationSettings.Loading = NotificationSettingsLoading;
