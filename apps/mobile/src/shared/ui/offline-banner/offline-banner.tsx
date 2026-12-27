import { useTrack } from '@src/shared/analytics';
import { ANIMATION } from '@src/shared/constants/animation';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { useAppLifecycleState } from '@src/shared/hooks/use-app-lifecycle-state';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useTranslation } from '@src/shared/i18n';
import { Surface } from 'heroui-native';
import { useEffect, useEffectEvent, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudOffIcon } from '../icon/icons';
import { Text } from '../text/text';
import { useToastPlacement } from '../toast/toast-layer';

const ICON_SIZE = 16;
/** Android는 뒤에 있는 앱의 연결을 막아, 돌아온 직후 잠깐 오프라인으로 보인다 */
const SHOW_DELAY_MS = 2 * SECOND_MS;

/** 루트에 한 번만 두고 화면 위에 겹친다. 헤더 버튼을 가리지 않게 토스트와 같은 자리를 쓰고, 아래 화면이 눌리게 누름은 받지 않는다 */
export function OfflineBanner() {
  const isOnline = useIsOnline();

  if (isOnline) {
    return null;
  }

  return <OfflineMessage />;
}

function OfflineMessage() {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const safeArea = useSafeAreaInsets();
  const { insets } = useToastPlacement();
  const { trackEvent } = useTrack();
  const isInBackground = useAppLifecycleState() === 'background';
  const [isShown, setIsShown] = useState(false);
  const message = t('offlineBanner.message');

  const show = useEffectEvent(() => {
    setIsShown(true);
    trackEvent('offline_banner_shown');
  });

  useEffect(() => {
    if (isInBackground || isShown) {
      return undefined;
    }

    const timer = setTimeout(() => show(), SHOW_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isInBackground, isShown]);

  useEffect(() => {
    if (isShown) {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [isShown, message]);

  if (!isShown) {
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
