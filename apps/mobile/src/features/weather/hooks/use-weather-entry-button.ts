import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';

import type { CurrentWeather } from '../domains/current-weather.model';
import { shouldFetchReport } from '../domains/location-reading.model';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { toWeatherHref } from '../schemas/weather-entry-params.schema';
import { getDisplayTemperature } from '../utils/weather-temperature.view-model';
import { useTemperatureUnit } from './use-temperature-unit';
import { useWeatherLocation } from './use-weather-location';

type Sky = Pick<CurrentWeather, 'condition' | 'isDaylight'>;

const DEFAULT_SKY = { condition: 'PARTLY_CLOUDY', isDaylight: true } as const satisfies Sky;

export interface WeatherEntryButton {
  condition: CurrentWeather['condition'];
  isDaylight: boolean;
  temperature: number | null;
  isPending: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}

/** 피드 머리에서 날씨 화면으로 가는 버튼. 받는 중이거나 위치·리포트가 없어도 날씨 화면(권한 안내·다시 시도)으로 가게 늘 있다 */
export function useWeatherEntryButton(): WeatherEntryButton {
  const { t } = useTranslation('weather');
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const unit = useTemperatureUnit();
  const location = useWeatherLocation();
  const isLocationBlocked = location.status === 'needsPermission' || location.status === 'denied';
  // 리포트 만료마다 다시 받는 폴링이 다른 탭·화면에 가려진 동안 돌지 않게 구독을 끊는다. 다시 보이면 낡은 리포트를 바로 받는다
  const isFocused = useIsFocused();
  const { data: weather, isPending } = useQuery({
    ...useGetWeatherReportQueryOptions({ refreshOnExpiry: isFocused }),
    select: WeatherReportSelect.badge,
    enabled: shouldFetchReport(location.status),
    subscribed: isFocused,
  });

  const badge = isLocationBlocked ? null : weather;
  const { condition, isDaylight }: Sky = badge?.current ?? DEFAULT_SKY;
  const temperature = badge != null ? getDisplayTemperature(badge.current.temperature, unit) : null;

  return {
    condition,
    isDaylight,
    temperature,
    isPending: isPending && !isLocationBlocked,
    // 헤더 폭에는 로고(1x 38pt)를 줄이지 않고 넣을 수 없어 날씨 화면으로 보내고 접근성 이름에 공급자를 밝힌다
    accessibilityLabel:
      badge != null
        ? t('badge.temperature', { temperature, serviceName: badge.serviceName })
        : t('badge.entry'),
    onPress: () =>
      push(toWeatherHref({ entry: 'feed_badge', openedAt: toEpochMs(getNowInstant()) })),
  };
}
