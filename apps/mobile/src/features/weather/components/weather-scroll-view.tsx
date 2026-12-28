import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useIsReduceTransparencyEnabled } from '@src/shared/hooks/use-is-reduce-transparency-enabled';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useShownHeaderHeight } from '@src/shared/hooks/use-shown-header-height';
import { AUTOMATIC_SCROLL_EDGES, Box, StyledSafeAreaView } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import { type PropsWithChildren } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, LinearGradient, Mask, mix, Rect, vec } from 'react-native-skia';
import { useUniwind, ScopedTheme, ScopedVariables } from 'uniwind';

import { getSkyCardColors } from '../constants/weather-colors.constants';
import { WEATHER_SCENE_PALETTES } from '../constants/weather-scene-palette.constants';
import { useIsWeatherSkyShown } from '../hooks/use-is-weather-sky-shown';
import { useWeatherScene } from '../hooks/use-weather-scene';
import { refreshWeather } from '../queries/weather-cache';
import { ScrimLayer } from './weather-scene-canvas/scrim-layer';
import { SkyGradientLayer } from './weather-scene-canvas/sky-gradient-layer';

/** 마지막 카드 아래 여백. 안전 영역에 더한다 */
const SCREEN_BOTTOM_PADDING = 24;
const IS_IOS = process.env.EXPO_OS === 'ios';
/** 헤더 끝에서 옅어지는 길이. 이보다 길면 지나가는 글자가 헤더 버튼 뒤로 비친다. 헤더가 이보다 낮은 iPhone Duo의 옆 레일 자세에서는 맨 위부터 옅어진다 */
const TOP_FADE_HEIGHT = 24;
/** ease-out으로 옅어져 경계선이 생기지 않는다 */
const FADE_STOPS = [
  [0, 1],
  [0.35, 0.72],
  [0.65, 0.3],
  [1, 0],
] as const;

interface WeatherScrollViewProps extends PropsWithChildren {
  bottomPadding?: number;
}

export function WeatherScrollView({
  children,
  bottomPadding = SCREEN_BOTTOM_PADDING,
}: WeatherScrollViewProps) {
  const queryClient = useQueryClient();
  const headerHeight = useShownHeaderHeight();
  const insets = useSafeAreaInsets();
  const isSkyShown = useIsWeatherSkyShown();
  const [isRefreshing, refresh] = useRefresh(() => refreshWeather(queryClient));

  return (
    <Box flex={1}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingTop: IS_IOS ? 0 : headerHeight,
          // iOS는 contentInsetAdjustmentBehavior가 아래 안전 영역을 이미 더한다
          paddingBottom: (IS_IOS ? 0 : insets.bottom) + bottomPadding,
        }}
        refreshControl={
          <RefreshControl
            tintColorClassName={cn('accent-muted', isSkyShown && 'accent-on-sky')}
            progressViewOffset={IS_IOS ? undefined : headerHeight}
            refreshing={isRefreshing}
            onRefresh={refresh}
          />
        }
      >
        <StyledSafeAreaView edges={AUTOMATIC_SCROLL_EDGES}>
          <WeatherScrollView.SkyTheme>{children}</WeatherScrollView.SkyTheme>
        </StyledSafeAreaView>
      </ScrollView>
      {isSkyShown && <TopFade height={headerHeight} />}
    </Box>
  );
}

/** 헤더 아래부터 홈 인디케이터 위까지 보이는 높이를 채워 안내가 그 가운데에 놓인다. 당겨서 새로고침은 그대로 쓴다 */
function WeatherScrollViewStatus({ children }: PropsWithChildren) {
  const window = useAppWindow();
  const headerHeight = useShownHeaderHeight();
  const insets = useSafeAreaInsets();

  return (
    <WeatherScrollView bottomPadding={0}>
      <Box className="px-6" style={{ minHeight: window.height - headerHeight - insets.bottom }}>
        {children}
      </Box>
    </WeatherScrollView>
  );
}
WeatherScrollView.Status = WeatherScrollViewStatus;

/** 배경과 같은 하늘·스크림 레이어를 창 크기로 그리고 위쪽만 남겨 이음매가 보이지 않게 한다. 헤더 바로 아래 첫 줄은 덮지 않는다 */
function TopFade({ height }: { height: number }) {
  const scene = useWeatherScene();
  const window = useAppWindow();
  const { theme } = useUniwind();
  // 화면 안에서 읽는 안전 영역에는 헤더가 이미 들어 있어 상태 표시줄 높이로 쓸 수 없다
  const solidHeight = Math.max(0, height - TOP_FADE_HEIGHT);

  return (
    <Box pointerEvents="none" className="absolute inset-x-0 top-0" style={{ height }}>
      <Canvas
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Mask
          mask={
            <Rect x={0} y={0} width={window.width} height={height}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, height)}
                colors={[
                  'rgba(255,255,255,1)',
                  ...FADE_STOPS.map(([, alpha]) => `rgba(255,255,255,${alpha})`),
                ]}
                positions={[
                  0,
                  ...FADE_STOPS.map(([offset]) => mix(offset, solidHeight, height) / height),
                ]}
              />
            </Rect>
          }
        >
          <SkyGradientLayer
            sky={scene.sky}
            isDark={theme === 'dark'}
            width={window.width}
            height={window.height}
          />
          <ScrimLayer isDaylight={scene.isDaylight} width={window.width} height={window.height} />
        </Mask>
      </Canvas>
    </Box>
  );
}

/** 하늘 위에서는 카드 면을 그 하늘의 색조로 물들이고 글과 그림을 흰색으로 바꾼다. 카드는 어디서나 같은 토큰을 쓴다 */
function WeatherScrollViewSkyTheme({ children }: PropsWithChildren) {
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
WeatherScrollView.SkyTheme = WeatherScrollViewSkyTheme;
