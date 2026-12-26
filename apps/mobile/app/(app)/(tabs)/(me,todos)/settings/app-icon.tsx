import { useAppIconService } from '@src/bootstrap/providers/di-context';
import { AppIconSelector } from '@src/features/device/app-icon/components/app-icon-selector';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  AppIconDuoIcon,
  Button,
  QueryErrorBoundary,
  SettingsListGroup,
  SettingsScreenLayout,
} from '@src/shared/ui';
import { Stack, useRouter } from 'expo-router';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

export default function AppIconScreen() {
  const { t } = useTranslation(['appIcon', 'settings']);
  // 지원 여부는 기기의 동기 값이라 쿼리 없이 읽는다
  const isAvailable = useAppIconService().isAvailable();

  return (
    <>
      <Stack.Screen options={{ title: t('settings:titles.appIcon') }} />

      <SettingsScreenLayout>
        {match(isAvailable)
          .with(false, () => <AppIconScreen.Unsupported />)
          .with(true, () => (
            <SettingsListGroup label={t('screen.label')}>
              <QueryErrorBoundary fallback={AppIconSelector.Error}>
                <Suspense fallback={<AppIconSelector.Loading />}>
                  <AppIconSelector />
                </Suspense>
              </QueryErrorBoundary>
            </SettingsListGroup>
          ))
          .exhaustive()}
      </SettingsScreenLayout>
    </>
  );
}

/** 아이콘 대신 고양이를 고를 수 있는 프로필 이미지로 이끈다 */
function AppIconScreenUnsupported() {
  const { t } = useTranslation(['appIcon', 'settings']);
  const router = useRouter();
  const openProfileImage = useNavigationTap(() => router.push('/settings/profile-image'));

  return (
    <SettingsListGroup.Empty
      icon={<SettingsListGroup.Icon Icon={AppIconDuoIcon} />}
      title={t('screen.unsupported')}
      button={
        <Button size="sm" onPress={openProfileImage}>
          {t('screen.changeProfileImage')}
        </Button>
      }
    />
  );
}
AppIconScreen.Unsupported = AppIconScreenUnsupported;
