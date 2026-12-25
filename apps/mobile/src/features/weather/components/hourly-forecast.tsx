import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import {
  formatClockTime,
  formatInstantHour,
  type DateFormatContext,
  type TimeFormat,
} from '@src/shared/date/format/date-format';
import { type Instant, toEpochMs } from '@src/shared/date/instant';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useMinimumFontScale } from '@src/shared/hooks/use-minimum-font-scale';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import { Box, Spacing, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Separator } from 'heroui-native';
import { memo } from 'react';
import { FlatList } from 'react-native';
import { match, P } from 'ts-pattern';

import { PRECIPITATION_CHANCE_TEXT_CLASS } from '../constants/weather-colors.constants';
import { LABELED_PRECIPITATION_CHANCE_MIN_PERCENT } from '../constants/weather.constants';
import type { HourlySky, HourlySummary } from '../domains/forecast-hour.model';
import { useFormatLocalTime, useLocationDateFormat } from '../hooks/use-location-date-format';
import { useTemperatureUnit } from '../hooks/use-temperature-unit';
import {
  type HourlyTimelineItem,
  useGetWeatherReportQueryOptions,
  WeatherReportSelect,
} from '../queries/weather.queries';
import {
  getPrecipitationSubjectLabelKey,
  getWeatherConditionLabelKey,
} from '../utils/weather-labels.view-model';
import {
  formatDegrees,
  formatTemperature,
  getDisplayTemperature,
} from '../utils/weather-temperature.view-model';
import { WeatherCard } from './weather-card';
import { WeatherIcon } from './weather-icon';

const SKY_BEFORE_KEYS = {
  clear: 'hourly.summary.skyBefore.clear',
  partlyCloudy: 'hourly.summary.skyBefore.partlyCloudy',
  cloudy: 'hourly.summary.skyBefore.cloudy',
  hazy: 'hourly.summary.skyBefore.hazy',
} as const satisfies Record<HourlySky, string>;

const SKY_AFTER_KEYS = {
  clear: 'hourly.summary.skyAfter.clear',
  partlyCloudy: 'hourly.summary.skyAfter.partlyCloudy',
  cloudy: 'hourly.summary.skyAfter.cloudy',
  hazy: 'hourly.summary.skyAfter.hazy',
} as const satisfies Record<HourlySky, string>;

const SKY_STEADY_KEYS = {
  clear: 'hourly.summary.steady.clear',
  partlyCloudy: 'hourly.summary.steady.partlyCloudy',
  cloudy: 'hourly.summary.steady.cloudy',
  hazy: 'hourly.summary.steady.hazy',
} as const satisfies Record<HourlySky, string>;

/** 12시간제는 "오후 10시"가 15pt 그대로 들어가도록 넓히고, 글자 배율에 비례해 늘린다 */
const CELL_WIDTH = { TWELVE_HOUR: 70, TWENTY_FOUR_HOUR: 58 } as const satisfies Record<
  TimeFormat,
  number
>;
const ICON_SIZE = 28;
/** 아이콘 아래에 강수 확률 줄까지 포함한 칸 높이. 확률이 없는 칸도 같은 높이를 차지한다. */
const CELL_ICON_HEIGHT = 50;
const INITIAL_RENDER_COUNT = 8;
/** 칸 줄 좌우 여백. getItemLayout의 칸 위치에도 더한다 */
const TIMELINE_INSET = 6;
const TIMELINE_CONTENT_STYLE = { paddingHorizontal: TIMELINE_INSET };
const LOADING_CELL_COUNT = 6;
/** 시안 온도 줄 19/24 -0.4. 맞는 토큰이 없어 앱 글자 크기 비율만 곱한다. */
const VALUE_TYPE = { fontSize: 19, lineHeight: 24, letterSpacing: -0.4 };

function getTimelineKey(item: HourlyTimelineItem): string {
  return item.kind === 'hour'
    ? String(toEpochMs(item.hour.startsAt))
    : `${item.kind}-${toEpochMs(item.at)}`;
}

/** 칸 목록은 분마다 select로 다시 고르지만 같으면 구조 공유로 앞의 참조를 돌려줘 칸이 시간이 바뀔 때만 다시 그려진다 */
export function HourlyForecast() {
  const { t } = useTranslation('weather');
  const unit = useTemperatureUnit();

  // select가 지금 시각으로 칸을 고르므로 조회보다 먼저 읽는다
  const now = useMinuteNow();
  const [{ data: weather }, { data: preference }] = useSuspenseQueries({
    queries: [
      { ...useGetWeatherReportQueryOptions(), select: WeatherReportSelect.hourly(now) },
      useGetPreferenceQueryOptions(),
    ],
  });

  const fontScaleRatio = useFontScaleRatio();
  const dateFormat = useLocationDateFormat(weather.timezone);

  const { timeline, summary } = weather;
  const { timeFormat } = preference;
  const cellWidth = CELL_WIDTH[timeFormat] * fontScaleRatio;

  // 칸마다 번역·단위 훅을 부르지 않게 글자까지 만들어 넘긴다. 글자가 같으면 칸은 다시 그려지지 않는다
  const describeItem = (item: HourlyTimelineItem) =>
    match(item)
      .with({ kind: 'hour' }, ({ hour, isNow }) => {
        const time = isNow
          ? t('hourly.now')
          : formatInstantHour(hour.startsAt, timeFormat, dateFormat);
        const temperature = getDisplayTemperature(hour.temperature, unit);
        return {
          label: time,
          value: formatDegrees(temperature),
          chance:
            LABELED_PRECIPITATION_CHANCE_MIN_PERCENT <= hour.precipitationChance
              ? t('details.percentValue', { value: hour.precipitationChance })
              : null,
          accessibilityLabel: t('hourly.item', {
            time,
            temperature,
            condition: t(getWeatherConditionLabelKey(hour.condition)),
            chance: hour.precipitationChance,
          }),
        };
      })
      .with({ kind: P.union('sunrise', 'sunset') }, ({ kind, at }) => {
        const time = formatClockTime(at, timeFormat, dateFormat);
        const event = kind === 'sunrise' ? t('hourly.sunrise') : t('hourly.sunset');
        return {
          label: time,
          value: event,
          chance: null,
          accessibilityLabel: t('hourly.sunItem', { time, event }),
        };
      })
      .exhaustive();

  if (timeline.length === 0) {
    return <HourlyForecast.Empty />;
  }

  return (
    <Box>
      <WeatherCard className="gap-0 px-0 py-3.5">
        {summary != null && (
          <>
            <HourlyForecast.Summary summary={summary} dateFormat={dateFormat} now={now} />
            <Separator thickness={0.5} className="mx-4 mt-3 bg-on-sky/[0.18]" />
          </>
        )}
        <FlatList
          horizontal
          data={timeline}
          keyExtractor={getTimelineKey}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={INITIAL_RENDER_COUNT}
          getItemLayout={(_, index) => ({
            length: cellWidth,
            offset: TIMELINE_INSET + cellWidth * index,
            index,
          })}
          className="mt-3"
          contentContainerStyle={TIMELINE_CONTENT_STYLE}
          renderItem={({ item }) => (
            <HourlyForecast.Item item={item} width={cellWidth} {...describeItem(item)} />
          )}
        />
      </WeatherCard>
    </Box>
  );
}

/** 문장 속 시각은 위치 벽시계가 기기와 다를 때만 '현지'를 붙인다. 칸마다 붙이면 좁은 칸이 넘쳐 문장에서만 밝힌다. */
function HourlyForecastSummary({
  summary,
  dateFormat,
  now,
}: {
  summary: HourlySummary;
  dateFormat: DateFormatContext;
  /** 부모가 조회에서 고를 때 쓴 시각. 1분 시계를 따로 구독하지 않고 같은 시각으로 글을 만든다 */
  now: Instant;
}) {
  const { t } = useTranslation('weather');
  const unit = useTemperatureUnit();
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const localTime = useFormatLocalTime(dateFormat.timezone, now);
  const hourLabel = (date: Instant) =>
    localTime(formatInstantHour(date, preference.timeFormat, dateFormat));

  const sentence = match(summary)
    .with({ kind: 'precipitationOngoing' }, ({ precipitationType, endsAt, isEndingOnLaterDay }) => {
      const subject = t(getPrecipitationSubjectLabelKey(precipitationType));
      if (endsAt == null) {
        return t('hourly.summary.ongoingAllDay', { subject });
      }
      const time = hourLabel(endsAt);
      return isEndingOnLaterDay
        ? t('hourly.summary.ongoingTomorrow', { subject, time })
        : t('hourly.summary.ongoing', { subject, time });
    })
    .with({ kind: 'precipitationUpcoming' }, (upcoming) => {
      const params = {
        subject: t(getPrecipitationSubjectLabelKey(upcoming.precipitationType)),
        time: hourLabel(upcoming.startsAt),
        sky: t(SKY_BEFORE_KEYS[upcoming.skyBefore]),
      };
      return upcoming.isStartingOnLaterDay
        ? t('hourly.summary.upcomingTomorrow', params)
        : t('hourly.summary.upcoming', params);
    })
    .with({ kind: 'skyChange' }, (change) => {
      const params = {
        time: hourLabel(change.changesAt),
        from: t(SKY_BEFORE_KEYS[change.from]),
        to: t(SKY_AFTER_KEYS[change.to]),
      };
      return change.isChangingOnLaterDay
        ? t('hourly.summary.skyChangeTomorrow', params)
        : t('hourly.summary.skyChange', params);
    })
    .with({ kind: 'steady' }, ({ sky, peak }) => {
      if (peak == null) {
        return t(SKY_STEADY_KEYS[sky]);
      }
      const params = {
        sky: t(SKY_BEFORE_KEYS[sky]),
        time: hourLabel(peak.at),
        temperature: formatTemperature(peak.temperature, unit),
      };
      return peak.extreme === 'highest'
        ? t('hourly.summary.highest', params)
        : t('hourly.summary.lowest', params);
    })
    .exhaustive();

  return (
    <Text size="b3" color="onSky" className="mx-4 leading-[22px]">
      {sentence}
    </Text>
  );
}
HourlyForecast.Summary = HourlyForecastSummary;

interface HourlyForecastItemProps {
  item: HourlyTimelineItem;
  width: number;
  /** 시각. 첫 칸은 '지금'이다 */
  label: string;
  /** 기온, 또는 일출·일몰 */
  value: string;
  /** 적을 만큼 높은 강수 확률 */
  chance: string | null;
  accessibilityLabel: string;
}

HourlyForecast.Item = memo(function Item({
  item,
  width,
  label,
  value,
  chance,
  accessibilityLabel,
}: HourlyForecastItemProps) {
  const fontScaleRatio = useFontScaleRatio();
  const labelMinimumFontScale = useMinimumFontScale('b3');
  const valueMinimumFontScale = useMinimumFontScale(VALUE_TYPE.fontSize);

  return (
    <VStack align="center" style={{ width }} accessible accessibilityLabel={accessibilityLabel}>
      <Text
        size="b3"
        weight={item.kind === 'hour' && item.isNow ? 'semibold' : 'medium'}
        color="onSky"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={labelMinimumFontScale}
        className="tabular-nums"
      >
        {label}
      </Text>
      {/* 강수 확률이 없는 칸도 같은 높이를 차지해 온도 줄이 칸마다 어긋나지 않는다 */}
      <VStack align="center" justify="center" style={{ height: CELL_ICON_HEIGHT }}>
        {item.kind === 'hour' ? (
          <WeatherIcon
            condition={item.hour.condition}
            isDaylight={item.hour.isDaylight}
            width={ICON_SIZE}
            height={ICON_SIZE}
          />
        ) : (
          <WeatherIcon.Glyph glyph={item.kind} width={ICON_SIZE} height={ICON_SIZE} />
        )}
        <Text
          size="e1"
          weight="semibold"
          className={cn('min-h-[14px] tabular-nums', PRECIPITATION_CHANCE_TEXT_CLASS)}
        >
          {chance}
        </Text>
      </VStack>
      <Text
        size="b1"
        color="onSky"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={valueMinimumFontScale}
        className="tabular-nums"
        style={{
          ...VALUE_TYPE,
          fontSize: VALUE_TYPE.fontSize * fontScaleRatio,
          lineHeight: VALUE_TYPE.lineHeight * fontScaleRatio,
        }}
      >
        {value}
      </Text>
    </VStack>
  );
});

function HourlyForecastLoading() {
  return (
    <WeatherCard className="gap-0 px-0 py-3.5">
      <TextSkeleton size="b3" className="mx-4 w-48 opacity-40" />
      <Separator thickness={0.5} className="mx-4 mt-3 bg-on-sky/[0.18]" />
      <Box className="mt-3 flex-row px-1.5">
        {range(LOADING_CELL_COUNT).map((index) => (
          <VStack key={index} align="center" style={{ width: CELL_WIDTH.TWENTY_FOUR_HOUR }}>
            <TextSkeleton size="b3" className="w-8 opacity-40" />
            {/* oxlint-disable-next-line aido/spacing-scale -- 불러오는 칸이 아이콘 칸 높이(CELL_ICON_HEIGHT)와 같은 자리를 잡는다 */}
            <Spacing size={CELL_ICON_HEIGHT} />
            <TextSkeleton size="b1" className="w-8 opacity-40" />
          </VStack>
        ))}
      </Box>
    </WeatherCard>
  );
}
HourlyForecast.Loading = HourlyForecastLoading;

function HourlyForecastEmpty() {
  return null;
}
HourlyForecast.Empty = HourlyForecastEmpty;
