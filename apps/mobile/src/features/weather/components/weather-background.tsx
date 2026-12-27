import { ANIMATION } from '@src/shared/constants/animation';
import { useShownHeaderHeight } from '@src/shared/hooks/use-shown-header-height';
import { usePaneColumns } from '@src/shared/ui';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIsWeatherSkyShown } from '../hooks/use-is-weather-sky-shown';
import { useWeatherScene } from '../hooks/use-weather-scene';
import { WeatherSceneCanvas } from './weather-scene-canvas/weather-scene-canvas';

const SKY_ENTERING = FadeIn.duration(ANIMATION.durationMs.normal).reduceMotion(ReduceMotion.System);

/** 해·달은 지명·기온이 놓인 단에 맞춘다. 넓은 화면은 왼쪽 단, iPhone Duo처럼 옆 레일이 있으면 레일을 뺀 영역이다. */
export function WeatherBackground() {
  const isSkyShown = useIsWeatherSkyShown();
  const scene = useWeatherScene();
  const headerHeight = useShownHeaderHeight();
  const { isSplit, primaryWidth } = usePaneColumns();
  const insets = useSafeAreaInsets();
  const heroWidth = isSplit ? primaryWidth : primaryWidth - insets.left - insets.right;

  if (!isSkyShown) {
    return null;
  }
  return (
    <Animated.View entering={SKY_ENTERING} style={StyleSheet.absoluteFill} pointerEvents="none">
      <WeatherSceneCanvas
        scene={scene}
        contentTop={headerHeight}
        heroLeft={insets.left}
        heroWidth={heroWidth}
      />
    </Animated.View>
  );
}
