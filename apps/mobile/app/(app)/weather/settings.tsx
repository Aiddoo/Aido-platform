import { WeatherNotificationSettings } from '@src/features/notification/components/weather-notification-settings';
import { QueryErrorBoundary, SettingsListGroup, SettingsScreenLayout } from '@src/shared/ui';
import { Suspense } from 'react';

export default function WeatherNotificationSettingsScreen() {
  return (
    <SettingsScreenLayout>
      <QueryErrorBoundary fallback={SettingsListGroup.Error}>
        <Suspense fallback={<WeatherNotificationSettings.Loading />}>
          <WeatherNotificationSettings />
        </Suspense>
      </QueryErrorBoundary>
    </SettingsScreenLayout>
  );
}
