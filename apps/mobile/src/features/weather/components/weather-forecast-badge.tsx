import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { PressableFeedback } from 'heroui-native';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import type { CurrentWeather } from '../domains/current-weather.model';
import { shouldFetchReport } from '../domains/location-reading.model';
import { useTemperatureUnit } from '../hooks/use-temperature-unit';
import { useWeatherLocation } from '../hooks/use-weather-location';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { toWeatherHref } from '../schemas/weather-entry-params.schema';
import { formatDegrees, getDisplayTemperature } from '../utils/weather-temperature.view-model';
import { WeatherIcon } from './weather-icon';

// 날씨 카드가 아니라 피드 머리 도구 막대에 있어 앱 기본 비율(useFontScaledSize)로 키운다
const BADGE_ICON_SIZE = 20;
/** 받기 전에도 기온이 없어도 같은 자리를 잡아 옆의 버튼이 밀리지 않는다 */
const BADGE_SLOT = {
  withTemperature: 'min-h-11 min-w-16',
  iconOnly: 'min-h-11 min-w-11',
} as const;

interface WeatherForecastBadgeProps {
  /** 좁은 화면과 큰 글자에서 헤더의 남은 할 일이 잘리지 않게 기온을 뺀다 */
  isTemperatureHidden?: boolean;
}

/** 헤더라 경계 대신 상태별로 그리고, 위치·리포트가 없어도 날씨 화면(권한 안내·다시 시도)으로 갈 배지를 남긴다. 주황 머리 위라 흰색이다 */
export function WeatherForecastBadge({ isTemperatureHidden = false }: WeatherForecastBadgeProps) {
  const slot = isTemperatureHidden ? BADGE_SLOT.iconOnly : BADGE_SLOT.withTemperature;
  const location = useWeatherLocation();
  // 리포트 만료마다 다시 받는 폴링이 다른 탭·화면에 가려진 동안 돌지 않게 구독을 끊는다. 다시 보이면 낡은 리포트를 바로 받는다
  const isFocused = useIsFocused();
  const { data: badge, isPending } = useQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.badge,
    enabled: shouldFetchReport(location.status),
    subscribed: isFocused,
  });

  return match(location)
    .with({ status: 'needsPermission' }, { status: 'denied' }, () => (
      <WeatherForecastBadge.Empty className={slot} />
    ))
    .with({ status: 'checking' }, { status: 'unavailable' }, { status: 'ready' }, () => {
      if (badge == null) {
        return isPending ? (
          <WeatherForecastBadge.Loading className={slot} />
        ) : (
          <WeatherForecastBadge.Empty className={slot} />
        );
      }
      return (
        <WeatherForecastBadge.Contents
          current={badge.current}
          serviceName={badge.serviceName}
          isTemperatureHidden={isTemperatureHidden}
          className={slot}
        />
      );
    })
    .exhaustive();
}

interface BadgeSlotProps {
  className: string;
}

interface WeatherForecastBadgeContentsProps extends BadgeSlotProps {
  current: CurrentWeather;
  serviceName: string;
  isTemperatureHidden: boolean;
}

/** 헤더 폭에는 로고(1x 38pt)를 줄이지 않고 넣을 수 없어 날씨 화면으로 보내고 접근성 이름에 공급자를 밝힌다 */
function WeatherForecastBadgeContents({
  current,
  serviceName,
  isTemperatureHidden,
  className,
}: WeatherForecastBadgeContentsProps) {
  const { t } = useTranslation('weather');
  const unit = useTemperatureUnit();
  const temperature = getDisplayTemperature(current.temperature, unit);

  return (
    <BadgeButton
      condition={current.condition}
      isDaylight={current.isDaylight}
      accessibilityLabel={t('badge.temperature', { temperature, serviceName })}
      className={className}
    >
      {!isTemperatureHidden && (
        <Text size="b2" weight="bold" color="onSky" className="tabular-nums">
          {formatDegrees(temperature)}
        </Text>
      )}
    </BadgeButton>
  );
}
WeatherForecastBadge.Contents = WeatherForecastBadgeContents;

/** 무엇이 올지 모르는 짧은 동안은 자리만 잡는다 */
function WeatherForecastBadgeLoading({ className }: BadgeSlotProps) {
  return <Box className={className} />;
}
WeatherForecastBadge.Loading = WeatherForecastBadgeLoading;

/** 받은 리포트가 없을 때(권한 안내 중·조회 실패) 기온 없이 날씨 화면으로 가는 길만 남긴다 */
function WeatherForecastBadgeEmpty({ className }: BadgeSlotProps) {
  const { t } = useTranslation('weather');

  return (
    <BadgeButton
      condition="PARTLY_CLOUDY"
      isDaylight
      accessibilityLabel={t('badge.entry')}
      className={className}
    />
  );
}
WeatherForecastBadge.Empty = WeatherForecastBadgeEmpty;

interface BadgeButtonProps
  extends BadgeSlotProps, Pick<CurrentWeather, 'condition' | 'isDaylight'> {
  accessibilityLabel: string;
  children?: ReactNode;
}

function BadgeButton({
  condition,
  isDaylight,
  accessibilityLabel,
  className,
  children,
}: BadgeButtonProps) {
  const fontScaledSize = useFontScaledSize();
  const openWeather = useOpenBadgeWeather();

  return (
    <PressableFeedback
      onPress={openWeather}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      className={cn('items-end justify-center', className)}
    >
      <HStack align="center" gap={6} className="px-1">
        <WeatherIcon
          condition={condition}
          isDaylight={isDaylight}
          width={fontScaledSize(BADGE_ICON_SIZE)}
          height={fontScaledSize(BADGE_ICON_SIZE)}
          variant="mono"
          colorClassName="text-on-sky"
        />
        {children}
      </HStack>
    </PressableFeedback>
  );
}

function useOpenBadgeWeather() {
  const router = useRouter();
  const push = useNavigationTap(router.push);

  return () => push(toWeatherHref({ entry: 'feed_badge', openedAt: toEpochMs(getNowInstant()) }));
}
