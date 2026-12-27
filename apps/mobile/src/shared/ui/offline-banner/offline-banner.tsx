import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useTranslation } from '@src/shared/i18n';
import { Surface } from 'heroui-native';
import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudOffIcon } from '../icon/icons';
import { Text } from '../text/text';
import { useToastPlacement } from '../toast/toast-layer';

const ICON_SIZE = 16;

/** 루트에 한 번만 두고 화면 위에 겹친다. 헤더 버튼을 가리지 않게 토스트와 같은 자리를 쓰고, 아래 화면이 눌리게 누름은 받지 않는다 */
export function OfflineBanner() {
  const isOnline = useIsOnline();
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const safeArea = useSafeAreaInsets();
  const { insets } = useToastPlacement();
  const message = t('offlineBanner.message');

  useEffect(() => {
    if (!isOnline) {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [isOnline, message]);

  if (isOnline) {
    return null;
  }

  return (
    <Animated.View
      entering={FadeIn.duration(ANIMATION.durationMs.normal).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(ANIMATION.durationMs.fast).reduceMotion(ReduceMotion.System)}
      pointerEvents="none"
      className="absolute items-center"
      style={{ ...insets, top: insets.top ?? safeArea.top }}
    >
      <Surface
        variant="secondary"
        className="flex-row items-center gap-1.5 rounded-full px-4 py-2"
        accessible
        accessibilityRole="text"
        accessibilityLabel={message}
        testID="offline-banner"
      >
        <CloudOffIcon
          width={fontScaledSize(ICON_SIZE)}
          height={fontScaledSize(ICON_SIZE)}
          colorClassName="text-foreground"
        />
        <Text size="e1" weight="medium" numberOfLines={2} className="shrink">
          {message}
        </Text>
      </Surface>
    </Animated.View>
  );
}
