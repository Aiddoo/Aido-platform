import { useIsReduceTransparencyEnabled } from '@src/shared/hooks/use-is-reduce-transparency-enabled';
import type { PropsWithChildren } from 'react';
import { ScopedTheme, ScopedVariables, useUniwind } from 'uniwind';

import { getSkyCardColors } from '../constants/weather-colors.constants';
import { WEATHER_SCENE_PALETTES } from '../constants/weather-scene-palette.constants';
import { useIsWeatherSkyShown } from '../hooks/use-is-weather-sky-shown';
import { useWeatherScene } from '../hooks/use-weather-scene';

/** 하늘 위에서는 카드 면을 그 하늘의 색조로 물들이고 글과 그림을 흰색으로 바꾼다. 카드는 어디서나 같은 토큰을 쓴다 */
export function WeatherSkyTheme({ children }: PropsWithChildren) {
  const { theme } = useUniwind();
  const isSkyShown = useIsWeatherSkyShown();
  const { sky } = useWeatherScene();
  const isOpaque = useIsReduceTransparencyEnabled();
  const { tint } = WEATHER_SCENE_PALETTES[sky];

  return (
    <ScopedTheme theme={isSkyShown ? 'dark' : theme}>
      <ScopedVariables variables={isSkyShown ? getSkyCardColors(tint, { isOpaque }) : {}}>
        {children}
      </ScopedVariables>
    </ScopedTheme>
  );
}
