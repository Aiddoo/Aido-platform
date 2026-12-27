import { ReleaseRow } from '@src/features/app-config/whats-new/components/release-row';
import {
  RELEASE_1_15_0,
  RELEASE_1_16_0,
  RELEASE_1_17_0,
  RELEASE_1_18_0,
  RELEASE_1_19_0,
  RELEASE_2_0_0,
} from '@src/features/app-config/whats-new/constants/releases.constants';
import { PATCH_NOTES_URL } from '@src/features/app-config/whats-new/constants/whats-new.constants';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { useTranslation } from '@src/shared/i18n';
import { useLanguage } from '@src/shared/providers/language-provider';
import {
  ReadableContent,
  SettingsListGroup,
  Spacing,
  StyledSafeAreaView,
  VStack,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

export default function WhatsNewReleasesScreen() {
  const { t } = useTranslation('whatsNew');

  return (
    <>
      <Stack.Screen options={{ title: t('list.title') }} />

      <StyledSafeAreaView edges={['left', 'right']} className="flex-1 bg-background">
        <ScrollView contentInsetAdjustmentBehavior="automatic">
          <ReadableContent className="px-4 pt-2 pb-6">
            {/* 지금 쓸 수 있는 기능을 출시마다 한 줄씩 쌓는다. 최신이 위다 */}
            <VStack gap={10}>
              <ReleaseRow release={RELEASE_2_0_0} />
              <ReleaseRow release={RELEASE_1_19_0} />
              <ReleaseRow release={RELEASE_1_18_0} />
              <ReleaseRow release={RELEASE_1_17_0} />
              <ReleaseRow release={RELEASE_1_16_0} />
              <ReleaseRow release={RELEASE_1_15_0} />
            </VStack>

            <Spacing size={16} />

            {/* 고친 점까지 담은 전체 내역은 앱에 묶지 않고 패치 노트에서 본다 */}
            <PatchNotesLink />
          </ReadableContent>
        </ScrollView>
      </StyledSafeAreaView>
    </>
  );
}

function PatchNotesLink() {
  const { t } = useTranslation('whatsNew');
  const { resolvedLanguage } = useLanguage();
  const openUrl = useOpenInAppBrowser();

  return (
    <SettingsListGroup>
      <SettingsListGroup.Item
        label={t('list.patchNotes')}
        description={t('list.patchNotesDescription')}
        onPress={() => openUrl(PATCH_NOTES_URL[resolvedLanguage])}
        testID="whats-new-patch-notes"
      />
    </SettingsListGroup>
  );
}
