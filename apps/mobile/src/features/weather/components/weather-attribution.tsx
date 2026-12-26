import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { formatClockTime } from '@src/shared/date/format/date-format';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { useTranslation } from '@src/shared/i18n';
import { getTouchTargetInset, Image, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import type { ImageLoadEventData } from 'expo-image';
import { PressableFeedback } from 'heroui-native';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { match } from 'ts-pattern';

import type { AttributionInfo } from '../domains/weather-report.model';
import { useFormatLocalTime, useLocationDateFormat } from '../hooks/use-location-date-format';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { getAttributionMark } from '../utils/weather-attribution.view-model';

/** Apple 지침: 로고는 1x 크기(높이 14pt) 그대로 그린다. 폭은 언어마다 달라 원본 비율을 따른다. */
const LOGO_HEIGHT = 14;
const LOGO_DEFAULT_ASPECT_RATIO = 38 / 14;
/** 링크 글자 줄(가장 작은 글꼴 단계에서 e1이 바뀌는 e2의 17pt). 시안 간격 그대로 두고 터치 영역만 44pt로 넓힌다. */
const LINK_LINE_HEIGHT = 17;
const LINK_HIT_SLOP = {
  top: getTouchTargetInset(LINK_LINE_HEIGHT),
  bottom: getTouchTargetInset(LINK_LINE_HEIGHT),
  left: 16,
  right: 16,
};

/** WeatherKit 이용 조건: 로고와 출처 링크를 분명히 보여 주고 로고는 변형 없이 쓴다. 날씨 화면 맨 아래 한 번만 둔다 */
export function WeatherAttribution() {
  const { t } = useTranslation('weather');
  const openUrl = useOpenInAppBrowser();
  const [{ data: weather }, { data: preference }] = useSuspenseQueries({
    queries: [
      { ...useGetWeatherReportQueryOptions(), select: WeatherReportSelect.attribution },
      useGetPreferenceQueryOptions(),
    ],
  });
  const dateFormat = useLocationDateFormat(weather.timezone);
  const now = useMinuteNow();
  const localTime = useFormatLocalTime(weather.timezone, now);
  const { attribution } = weather;

  return (
    <VStack align="center" gap={4} className="pt-3.5 pb-1.5">
      <WeatherAttribution.Mark attribution={attribution} />
      <Text size="e1" align="center" color="onSky" className="tabular-nums opacity-[0.88]">
        {t('attribution.updatedAt', {
          source: attribution.serviceName,
          time: localTime(formatClockTime(weather.fetchedAt, preference.timeFormat, dateFormat)),
        })}
      </Text>
      <PressableFeedback
        accessibilityRole="link"
        accessibilityLabel={t('attribution.openSources', {
          serviceName: attribution.serviceName,
        })}
        onPress={() => openUrl(attribution.legalPageUrl)}
        hitSlop={LINK_HIT_SLOP}
      >
        <Text size="e1" color="onSky">
          {t('attribution.sources')}
        </Text>
      </PressableFeedback>
    </VStack>
  );
}

/** 로고를 받지 못하거나 불러오지 못해도 서비스 이름으로 바꿔 출처 표기가 사라지지 않게 한다. */
function WeatherAttributionMark({ attribution }: { attribution: AttributionInfo }) {
  const { scale } = useWindowDimensions();
  const [hasLogoFailed, setHasLogoFailed] = useState(false);
  const [aspectRatio, setAspectRatio] = useState(LOGO_DEFAULT_ASPECT_RATIO);
  const mark = getAttributionMark(attribution, scale);

  const handleLoad = ({ source }: ImageLoadEventData) => {
    if (source.width > 0 && source.height > 0) {
      setAspectRatio(source.width / source.height);
    }
  };

  const textMark = (
    <Text size="e1" weight="semibold" color="onSky">
      {attribution.serviceName}
    </Text>
  );

  return match(mark)
    .with({ kind: 'text' }, () => textMark)
    .with({ kind: 'logo' }, ({ uri }) =>
      hasLogoFailed ? (
        textMark
      ) : (
        <Image
          source={{ uri }}
          style={{ height: LOGO_HEIGHT, aspectRatio }}
          contentFit="contain"
          accessibilityLabel={attribution.serviceName}
          accessibilityIgnoresInvertColors
          onLoad={handleLoad}
          onError={() => setHasLogoFailed(true)}
        />
      ),
    )
    .exhaustive();
}
WeatherAttribution.Mark = WeatherAttributionMark;

function WeatherAttributionLoading() {
  return (
    <VStack align="center" gap={4} className="pt-3.5 pb-1.5">
      <TextSkeleton size="e1" className="w-16 opacity-40" />
      <TextSkeleton size="e1" className="w-32 opacity-40" />
      <TextSkeleton size="e1" className="w-20 opacity-40" />
    </VStack>
  );
}
WeatherAttribution.Loading = WeatherAttributionLoading;
