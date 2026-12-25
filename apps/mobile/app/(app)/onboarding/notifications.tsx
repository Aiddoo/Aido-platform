import { PushPermissionOnboardingActions } from '@src/features/notification/components/push-permission-onboarding-actions';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  H3,
  Mascot,
  ReadableContent,
  Spacing,
  StyledSafeAreaView,
  Text,
  VStack,
} from '@src/shared/ui';

/** 첫 할 일을 적은 직후, 또는 할 일 없이 다른 날 다시 왔을 때 한 번 열린다. 시스템 창을 흉내 내지 않고, 거절해도 앱은 그대로 쓸 수 있다 */
export default function NotificationOnboardingScreen() {
  const { t } = useTranslation('notification');

  return (
    <StyledSafeAreaView className="flex-1 bg-background" testID="push-onboarding-screen">
      <ReadableContent flex={1}>
        <VStack flex={1} align="center" justify="center" className="px-6">
          <Mascot pose="seated" className="h-28" />

          <Spacing size={20} />

          <H3 align="center" textBreakStrategy="highQuality">
            {t('permission.onboarding.title')}
          </H3>

          <Spacing size={8} />

          <Text size="b3" color="muted" align="center">
            {t('permission.onboarding.description')}
          </Text>
        </VStack>

        <Box className="px-4 pb-4">
          <PushPermissionOnboardingActions />
        </Box>
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
