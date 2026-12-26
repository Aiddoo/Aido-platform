import BellIcon from '@assets/toolbar-icons/bell.png';
import RefreshIcon from '@assets/toolbar-icons/refresh.png';
import { SKY_BACKDROP_COLOR } from '@src/features/weather/constants/weather-colors.constants';
import { shouldFetchReport } from '@src/features/weather/domains/location-reading.model';
import { useWeatherLocation } from '@src/features/weather/hooks/use-weather-location';
import {
  getWeatherReportsFilters,
  refreshWeather,
} from '@src/features/weather/queries/weather-cache';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { useAppTheme } from '@src/shared/providers/theme-provider';
import {
  SHEET_ROUTE_SCREEN_OPTIONS,
  useStackBackToolbar,
  useStackScreenOptions,
} from '@src/shared/ui';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useRouter, Stack } from 'expo-router';

const ALERT_SETTINGS_ICON = process.env.EXPO_OS === 'ios' ? 'bell' : BellIcon;
const REFRESH_ICON = process.env.EXPO_OS === 'ios' ? 'arrow.clockwise' : RefreshIcon;

// 화면의 Stack.Toolbar로 옮기면 그려지기 전 헤더가 비어 깜박일 수 있어 기기에서 확인하기 전까지 레이아웃이 읽는다
export default function WeatherLayout() {
  const { t } = useTranslation(['weather', 'notification']);
  const location = useWeatherLocation();
  // 리포트가 없으면 하늘 장면 대신 흰 면의 위치 권한 안내라 기본 헤더 색을 쓴다
  const isSkyScene = shouldFetchReport(location.status);
  /** 하늘 장면 위 헤더 버튼의 둥근 유리 면. iOS는 네이티브 유리 버튼이 그린다. */
  const skyButtonContainerColor = useResolvedColor('text-on-sky/16');
  const headerButtonContainerColor = isSkyScene ? skyButtonContainerColor : undefined;
  const backToolbar = useStackBackToolbar({
    fallbackHref: '/feed',
    buttonContainerColor: headerButtonContainerColor,
  });
  const router = useRouter();
  const pushOnce = useNavigationTap(router.push);
  const queryClient = useQueryClient();
  const isRefreshing = useIsFetching(getWeatherReportsFilters()) > 0;
  const skyTintColor = useResolvedColor('text-on-sky');
  const surfaceTintColor = useResolvedColor('text-foreground');
  const { resolvedTheme } = useAppTheme();
  const settingsHeaderOptions = useStackScreenOptions({ hasContentBackground: true });

  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerShadowVisible: false,
        headerTintColor: isSkyScene ? skyTintColor : surfaceTintColor,
        title: '',
        statusBarStyle: isSkyScene || resolvedTheme === 'dark' ? 'light' : 'dark',
        contentStyle: { backgroundColor: SKY_BACKDROP_COLOR },
      }}
    >
      <Stack.Screen name="index" options={{ scrollEdgeEffects: { top: 'soft' } }}>
        {backToolbar}
        <Stack.Toolbar placement="right" buttonContainerColor={headerButtonContainerColor}>
          <Stack.Toolbar.Button
            icon={REFRESH_ICON}
            accessibilityLabel={t('attribution.refresh')}
            hidden={!isSkyScene}
            disabled={isRefreshing}
            onPress={() => refreshWeather(queryClient)}
          >
            {t('attribution.refresh')}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Button
            icon={ALERT_SETTINGS_ICON}
            accessibilityLabel={t('titles.settings')}
            onPress={() => pushOnce('/weather/settings')}
          >
            {t('titles.settings')}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      </Stack.Screen>
      {/* 마이 탭의 같은 설정으로 보내면 탭 묶음이 날씨 위에 새로 쌓여 뒤로 갈 곳이 없다. 날씨 Stack에 열어 네이티브 뒤로 가기가 날씨로 돌아간다 */}
      <Stack.Screen
        name="settings"
        options={{
          ...settingsHeaderOptions,
          headerTransparent: false,
          title: t('notification:titles.weather'),
          statusBarStyle: resolvedTheme === 'dark' ? 'light' : 'dark',
        }}
      />
      <Stack.Screen name="reschedule" options={SHEET_ROUTE_SCREEN_OPTIONS} />
    </Stack>
  );
}
