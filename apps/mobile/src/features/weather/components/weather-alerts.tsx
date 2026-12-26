import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack } from '@src/shared/analytics';
import { formatClockTime } from '@src/shared/date/format/date-format';
import { type Instant } from '@src/shared/date/instant';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { useTranslation } from '@src/shared/i18n';
import { ArrowRightIcon, HStack, Text, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';

import { type WeatherAlert, WeatherAlertPolicy } from '../domains/weather-alert.model';
import { useFormatLocalTime, useLocationDateFormat } from '../hooks/use-location-date-format';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { WeatherCard } from './weather-card';
import { WeatherIcon } from './weather-icon';

const GLYPH_SIZE = 24;
const CHEVRON_SIZE = 14;

/** 서버가 심각도 순으로 보내므로 가장 심각한 특보 하나만 카드로 보이고 나머지는 개수로 알린다 */
export function WeatherAlerts() {
  // select가 지금 시각으로 만료된 특보를 빼므로 조회보다 먼저 읽는다
  const now = useMinuteNow();
  const { data: weather } = useSuspenseQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.alerts(now),
  });
  const [mostSevere, ...rest] = weather.alerts;

  if (mostSevere == null) {
    return <WeatherAlerts.Empty />;
  }
  return (
    <WeatherAlerts.Item
      alert={mostSevere}
      otherCount={rest.length}
      timezone={weather.timezone}
      now={now}
    />
  );
}

interface WeatherAlertItemProps {
  alert: WeatherAlert;
  otherCount: number;
  timezone: string;
  /** 부모가 조회에서 고를 때 쓴 시각. 1분 시계를 따로 구독하지 않고 같은 시각으로 글을 만든다 */
  now: Instant;
}

function WeatherAlertsItem({ alert, otherCount, timezone, now }: WeatherAlertItemProps) {
  const { t } = useTranslation('weather');
  const openUrl = useOpenInAppBrowser();
  const { trackEvent } = useTrack();
  const fontScaleRatio = useFontScaleRatio();
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormat = useLocationDateFormat(timezone);
  const localTime = useFormatLocalTime(timezone, now);
  const time = (date: Instant) =>
    localTime(formatClockTime(date, preference.timeFormat, dateFormat));
  const period = WeatherAlertPolicy.isInEffect(alert, now)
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
          <WeatherIcon.Glyph glyph="warning" width={glyphSize} height={glyphSize} />
          <VStack flex={1} gap={1}>
            <Text size="b2" weight="semibold" className="leading-[22px] tracking-[-0.3px]">
              {title}
            </Text>
            <Text size="b4" color="muted" className="leading-[18px]">
              {subtitle}
            </Text>
          </VStack>
          <ArrowRightIcon width={chevronSize} height={chevronSize} colorClassName="text-muted" />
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
