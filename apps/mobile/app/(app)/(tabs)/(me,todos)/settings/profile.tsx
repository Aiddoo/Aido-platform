import { LinkedAccountCountValue } from '@src/features/identity/auth/components/linked-account-count-value';
import { AccountSettingsList } from '@src/features/identity/user/components/account-settings-list';
import { ProfileHeader } from '@src/features/identity/user/components/profile-header';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  LinkDuoIcon,
  QueryErrorBoundary,
  SettingsListGroup,
  SettingsScreenLayout,
} from '@src/shared/ui';
import { useRouter, Stack } from 'expo-router';
import { Suspense } from 'react';

export default function ProfileScreen() {
  const router = useRouter();
  const pushOnce = useNavigationTap(router.push);
  const { t } = useTranslation('settings');

  return (
    <>
      <Stack.Screen options={{ title: t('titles.profile') }} />

      <SettingsScreenLayout>
        <QueryErrorBoundary fallback={ProfileHeader.Error}>
          <Suspense fallback={<ProfileHeader.Loading />}>
            <ProfileHeader />
          </Suspense>
        </QueryErrorBoundary>

        <QueryErrorBoundary fallback={AccountSettingsList.Error}>
          <Suspense fallback={<AccountSettingsList.Loading />}>
            <AccountSettingsList />
          </Suspense>
        </QueryErrorBoundary>

        <SettingsListGroup>
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={LinkDuoIcon} />}
            label={t('titles.linkedAccounts')}
            value={<LinkedAccountCountValue />}
            onPress={() => pushOnce('/settings/linked-accounts')}
          />
        </SettingsListGroup>
      </SettingsScreenLayout>
    </>
  );
}
