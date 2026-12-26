import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack } from '@src/shared/analytics';
import { formatClockTime } from '@src/shared/date/format/date-format';
import { type Instant } from '@src/shared/date/instant';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { useTranslation } from '@src/shared/i18n';
import { ArrowRightIcon, HStack, Text } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import type { ReactNode } from 'react';

import { SKY_TEXT_SHADOW } from '../constants/weather-colors.constants';
import { type WeatherAlert, WeatherAlertPolicy } from '../domains/weather-alert.model';
import { useFormatLocalTime, useLocationDateFormat } from '../hooks/use-location-date-format';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { WeatherIcon } from './weather-icon';

const GLYPH_SIZE = 18;
const CHEVRON_SIZE = 12;

interface WeatherAlertsProps {
  /** 특보가 없을 때 같은 자리에 두는 것 */
  fallback?: ReactNode;
}

/** 서버가 심각도 순으로 보내므로 가장 심각한 특보 하나만 기온 아래 한 줄로 보이고 나머지는 개수로 알린다 */
export function WeatherAlerts({ fallback = null }: WeatherAlertsProps) {
  // select가 지금 시각으로 만료된 특보를 빼므로 조회보다 먼저 읽는다
  const now = useMinuteNow();
  const { data: weather } = useSuspenseQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.alerts(now),
  });
  const [mostSevere, ...rest] = weather.alerts;

  if (mostSevere == null) {
    return fallback;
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
      className="mt-2 min-h-11 items-center justify-center px-2"
      onPress={handlePress}
    >
      <HStack gap={6} align="center">
        <WeatherIcon.Glyph
          glyph="warning"
          variant="mono"
          colorClassName="text-on-sky"
          width={glyphSize}
          height={glyphSize}
        />
        <Text
          size="b3"
          weight="semibold"
          color="onSky"
          align="center"
          className="shrink"
          style={SKY_TEXT_SHADOW}
        >
          {title}
        </Text>
        <ArrowRightIcon
          width={chevronSize}
          height={chevronSize}
          colorClassName="text-on-sky/[0.78]"
        />
      </HStack>
      {/* WeatherKit 이용 조건: 특보에는 발표한 기관의 이름과 상세 링크가 있어야 한다 */}
      <Text size="b4" align="center" className="text-on-sky/[0.78]" style={SKY_TEXT_SHADOW}>
        {subtitle}
      </Text>
    </PressableFeedback>
  );
}
WeatherAlerts.Item = WeatherAlertsItem;
