import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack } from '@src/shared/analytics';
import { formatClockTime, type TimeFormat } from '@src/shared/date/format/date-format';
import { type Instant } from '@src/shared/date/instant';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { useTranslation } from '@src/shared/i18n';
import { ArrowRightIcon, Box, HStack, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQueries } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';

import { ALERT_GLYPH_BACKGROUND_CLASS } from '../constants/weather-colors.constants';
import { type WeatherAlert, WeatherAlertPolicy } from '../domains/weather-alert.model';
import { useFormatLocalTime, useLocationDateFormat } from '../hooks/use-location-date-format';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { WeatherCard } from './weather-card';
import { WeatherIcon } from './weather-icon';

const GLYPH_SIZE = 18;
const CHEVRON_SIZE = 14;

/** 서버가 심각도 순으로 보내므로 가장 심각한 특보 하나만 카드로 보이고 나머지는 개수로 알린다 */
export function WeatherAlerts() {
  // select가 지금 시각으로 만료된 특보를 빼므로 조회보다 먼저 읽는다
  const now = useMinuteNow();
  const [{ data: weather }, { data: preference }] = useSuspenseQueries({
    queries: [
      { ...useGetWeatherReportQueryOptions(), select: WeatherReportSelect.alerts(now) },
      useGetPreferenceQueryOptions(),
    ],
  });
  const [mostSevere, ...rest] = weather.alerts;

  if (mostSevere == null) {
    return <WeatherAlerts.Empty />;
  }
  return (
    <WeatherAlerts.Item
      alert={mostSevere}
      isInEffect={WeatherAlertPolicy.isInEffect(mostSevere, now)}
      otherCount={rest.length}
      timezone={weather.timezone}
      timeFormat={preference.timeFormat}
      now={now}
    />
  );
}

interface WeatherAlertItemProps {
  alert: WeatherAlert;
  isInEffect: boolean;
  otherCount: number;
  timezone: string;
  timeFormat: TimeFormat;
  now: Instant;
}

function WeatherAlertsItem({
  alert,
  isInEffect,
  otherCount,
  timezone,
  timeFormat,
  now,
}: WeatherAlertItemProps) {
  const { t } = useTranslation('weather');
  const openUrl = useOpenInAppBrowser();
  const { trackEvent } = useTrack();
  const fontScaleRatio = useFontScaleRatio();
  const dateFormat = useLocationDateFormat(timezone);
  const localTime = useFormatLocalTime(timezone, now);
  const time = (date: Instant) => localTime(formatClockTime(date, timeFormat, dateFormat));
  const period = isInEffect
    ? t('alerts.until', { time: time(alert.expiresAt) })
    : t('alerts.startsAt', { time: time(alert.effectiveAt) });
  const title = t('alerts.period', { title: alert.title, period });
  const source =
    alert.areaName == null
      ? t('alerts.issuedBy', { source: alert.source })
      : t('alerts.area', { source: alert.source, area: alert.areaName });
  const subtitle =
    otherCount > 0
      ? t('alerts.sourceWithMore', { source, more: t('alerts.more', { count: otherCount }) })
      : source;
  const chevronSize = Math.round(CHEVRON_SIZE * fontScaleRatio);
  const glyphSize = Math.round(GLYPH_SIZE * fontScaleRatio);

  const handlePress = () => {
    trackEvent('weather_alert_opened', { severity: alert.severity });
    openUrl(alert.detailsUrl);
  };

  return (
    <PressableFeedback
      accessibilityRole="link"
      accessibilityLabel={t('alerts.label', { title, subtitle })}
      accessibilityHint={t('alerts.openDetails')}
      onPress={handlePress}
    >
      <WeatherCard tone="alert">
        <HStack gap={12} align="center">
          <Box
            className={cn(
              'size-[34px] items-center justify-center rounded-full',
              ALERT_GLYPH_BACKGROUND_CLASS,
            )}
          >
            <WeatherIcon.Glyph glyph="warning" width={glyphSize} height={glyphSize} />
          </Box>
          <VStack flex={1} gap={1}>
            <Text
              size="b2"
              weight="semibold"
              color="onSky"
              className="leading-[22px] tracking-[-0.3px]"
            >
              {title}
            </Text>
            <Text size="b4" className="leading-[18px] text-on-sky/75">
              {subtitle}
            </Text>
          </VStack>
          <ArrowRightIcon
            width={chevronSize}
            height={chevronSize}
            colorClassName="text-on-sky/60"
          />
        </HStack>
      </WeatherCard>
    </PressableFeedback>
  );
}
WeatherAlerts.Item = WeatherAlertsItem;

function WeatherAlertsEmpty() {
  return null;
}
WeatherAlerts.Empty = WeatherAlertsEmpty;
