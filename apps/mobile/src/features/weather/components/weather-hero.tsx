import { ANIMATION } from '@src/shared/constants/animation';
import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { type Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useMinimumFontScale } from '@src/shared/hooks/use-minimum-font-scale';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import { useSystemLocale } from '@src/shared/infra/localization/device-locale';
import { Box, HStack, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import Animated, { Easing, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { HERO_TEXT_SHADOW_COLOR } from '../constants/weather-colors.constants';
import type { ForecastDay } from '../domains/forecast-day.model';
import type { PlaceName } from '../domains/location-reading.model';
import { useTemperatureUnit } from '../hooks/use-temperature-unit';
import { useWeatherLocation } from '../hooks/use-weather-location';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { findForeignCountryName } from '../utils/foreign-country-name.view-model';
import { getWeatherConditionLabelKey } from '../utils/weather-labels.view-model';
import {
  type TemperatureReading,
  formatTemperature,
  getDisplayTemperature,
  getTemperatureReading,
} from '../utils/weather-temperature.view-model';
import { WeatherIcon } from './weather-icon';

const HERO_TEXT_SHADOW = {
  textShadowColor: HERO_TEXT_SHADOW_COLOR,
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 12,
} as const;
const PLACE_TYPE = { fontSize: 32, lineHeight: 40, letterSpacing: -0.9 };
/** 긴 도시 이름은 72%까지 줄이고, 그래도 넘치면 말줄임한다. */
const PLACE_MINIMUM_FONT_SCALE = 0.72;
const LINE_TYPE = { fontSize: 21, lineHeight: 28, letterSpacing: -0.4 };
/** 시안 V2Spec §6: 히어로 글자는 앱 글자 크기를 따르되 1.2배까지만 키운다. */
const MAX_HERO_SCALE = 1.2;
/** 세 자리(100)는 한 줄에 들어가도록 display(96)에서 76으로 줄인다. */
const LONG_TEMPERATURE_LENGTH = 3;
const LONG_TEMPERATURE_FONT_SIZE = 76;
const TEMPERATURE_LETTER_SPACING_EM = -0.06;
/** display 토큰 크기. 줄 높이·자간을 글자 크기에 맞춰 조일 때만 쓴다. */
const DISPLAY_FONT_SIZE = 96;
/** 숫자 글리프 높이가 플랫폼마다 달라(iOS는 위, Android는 아래) 위아래 간격이 같아 보이도록 em 단위로 옮긴다 */
const TEMPERATURE_OFFSET_EM =
  process.env.EXPO_OS === 'ios'
    ? { top: 0.06, bottomTrim: 0.14 }
    : { top: -0.05, bottomTrim: 0.03 };
/** 영하 기호는 숫자의 0.52배로 세로 가운데, °는 0.42배로 위쪽. 글리프 높이가 플랫폼마다 달라 em 단위다 */
const SIGN = {
  scale: 0.52,
  top: process.env.EXPO_OS === 'ios' ? 0.27 : 0.33,
} as const;
/** 숫자가 가운데에 오도록 양쪽에 같은 폭의 기호 자리를 둔다. */
const SYMBOL_SLOT_EM = 0.32;
const DEGREE = {
  scale: 0.42,
  top: process.env.EXPO_OS === 'ios' ? 0.1 : 0.18,
} as const;
const HERO_ENTERING = FadeInDown.duration(ANIMATION.durationMs.emphasis)
  .easing(Easing.bezier(0.2, 0.8, 0.2, 1).factory())
  .withInitialValues({ opacity: 0, translateY: 10 })
  .reduceMotion(ReduceMotion.System);

function scaleType(type: typeof PLACE_TYPE, scale: number) {
  return {
    ...HERO_TEXT_SHADOW,
    fontSize: type.fontSize * scale,
    lineHeight: type.lineHeight * scale,
    letterSpacing: type.letterSpacing * scale,
  };
}

export function WeatherHero() {
  const { t } = useTranslation('weather');
  const location = useWeatherLocation();
  const scale = Math.min(useFontScaleRatio(), MAX_HERO_SCALE);
  const placeStyle = scaleType(PLACE_TYPE, scale);
  const lineStyle = scaleType(LINE_TYPE, scale);
  const unit = useTemperatureUnit();
  const isReduceMotionEnabled = useIsReduceMotionEnabled();
  // select가 지금 시각으로 오늘 예보를 고르므로 조회보다 먼저 읽는다
  const now = useMinuteNow();
  const { data: weather } = useSuspenseQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.hero(now),
  });
  const { today } = weather;
  const readyLocation = location.status === 'ready' ? location : null;
  const place = readyLocation?.place ?? null;
  const countryCode = readyLocation?.countryCode ?? null;
  const isLastKnown = readyLocation?.isLastKnown === true;
  const title = place?.city ?? t(isLastKnown ? 'hero.lastLocation' : 'hero.currentLocation');
  const reading = getTemperatureReading(getDisplayTemperature(weather.current.temperature, unit));
  const condition = t(getWeatherConditionLabelKey(weather.current.condition));
  const temperature = reading.isBelowZero
    ? t('hero.temperatureBelowZero', { count: reading.magnitude })
    : t('hero.temperature', { count: reading.magnitude });

  return (
    // Android는 애니메이션을 끈 기기에서 entering을 건너뛰며 처음 값(opacity 0)에 머물러 지역·기온이 안 보인다
    <Animated.View entering={isReduceMotionEnabled ? undefined : HERO_ENTERING}>
      <VStack align="center">
        <VStack
          align="center"
          className="w-full"
          accessible
          accessibilityRole="summary"
          accessibilityLabel={t('hero.summary', {
            place: place == null ? title : compact([place.city, place.district]).join(' '),
            temperature,
            condition,
          })}
        >
          {place != null && (
            <WeatherHero.LocationLabel
              countryCode={countryCode}
              district={place.district}
              isLastKnown={isLastKnown}
            />
          )}
          <Text
            weight="medium"
            align="center"
            tone="onSky"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={PLACE_MINIMUM_FONT_SCALE}
            className="mt-0.5 max-w-full"
            style={placeStyle}
          >
            {title}
          </Text>
          <WeatherHero.Temperature reading={reading} />
          <Text
            weight="medium"
            align="center"
            className="mt-0.5 text-on-sky/[0.92]"
            style={lineStyle}
          >
            {condition}
          </Text>
          {today != null && (
            <Text weight="medium" align="center" tone="onSky" style={lineStyle}>
              {t('hero.highLow', {
                high: formatTemperature(today.temperatureMax, unit),
                low: formatTemperature(today.temperatureMin, unit),
              })}
            </Text>
          )}
        </VStack>
        {today?.restOfDay != null && <WeatherHero.RestOfDay restOfDay={today.restOfDay} />}
        {weather.isStale && <WeatherHero.StaleNotice fetchedAt={weather.fetchedAt} now={now} />}
      </VStack>
    </Animated.View>
  );
}

/** 기기 위치 지명일 때만 보이고, 권한을 확인하지 못해 직전 위치를 쓰면 현재 위치가 아니라 마지막 위치로 적는다 */
function WeatherHeroLocationLabel({
  countryCode,
  district,
  isLastKnown,
}: {
  countryCode: string | null;
  district: PlaceName['district'];
  isLastKnown: boolean;
}) {
  const { t, i18n } = useTranslation('weather');
  const deviceLocale = useSystemLocale();
  const minimumFontScale = useMinimumFontScale('b4');
  const country = findForeignCountryName({ countryCode }, deviceLocale.regionCode, i18n.language);
  const area = compact([country, district]).join(' · ');

  return (
    // oxlint-disable-next-line aido/spacing-scale -- 위치 아이콘과 글자 사이. 규격 단계 사이 5px을 쓴다
    <HStack align="center" gap={5}>
      <WeatherIcon.Card glyph="location" size={11} colorClassName="text-on-sky/[0.78]" />
      <Text
        size="b4"
        weight="medium"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={minimumFontScale}
        className="text-on-sky/[0.78]"
        style={HERO_TEXT_SHADOW}
      >
        {match({ isLastKnown, hasArea: area.length > 0 })
          .with({ isLastKnown: true, hasArea: true }, () => t('hero.lastLocationIn', { area }))
          .with({ isLastKnown: true, hasArea: false }, () => t('hero.lastLocation'))
          .with({ isLastKnown: false, hasArea: true }, () => t('hero.currentLocationIn', { area }))
          .with({ isLastKnown: false, hasArea: false }, () => t('hero.currentLocation'))
          .exhaustive()}
      </Text>
    </HStack>
  );
}
WeatherHero.LocationLabel = WeatherHeroLocationLabel;

/** 크기는 앱 글자 크기와 무관한 display 토큰을 쓰고 세 자리만 76으로 줄인다 */
function WeatherHeroTemperature({ reading }: { reading: TemperatureReading }) {
  const digits = String(reading.magnitude);
  const isLong = digits.length >= LONG_TEMPERATURE_LENGTH;
  const fontSize = isLong ? LONG_TEMPERATURE_FONT_SIZE : DISPLAY_FONT_SIZE;
  const style = {
    ...HERO_TEXT_SHADOW,
    ...(isLong ? { fontSize: LONG_TEMPERATURE_FONT_SIZE } : null),
    lineHeight: fontSize,
  };
  const slotWidth = fontSize * SYMBOL_SLOT_EM;

  return (
    <HStack
      align="start"
      style={{
        marginTop: fontSize * TEMPERATURE_OFFSET_EM.top,
        marginBottom: -fontSize * TEMPERATURE_OFFSET_EM.bottomTrim,
      }}
    >
      <Box style={{ width: slotWidth }} className="items-end">
        {reading.isBelowZero && (
          <WeatherHero.TemperatureSymbol fontSize={fontSize} symbol={SIGN} value="−" />
        )}
      </Box>
      <Text
        size="display"
        tone="onSky"
        weight="normal"
        style={{ ...style, letterSpacing: fontSize * TEMPERATURE_LETTER_SPACING_EM }}
      >
        {digits}
      </Text>
      <Box style={{ width: slotWidth }} className="items-start">
        <WeatherHero.TemperatureSymbol fontSize={fontSize} symbol={DEGREE} value="°" />
      </Box>
    </HStack>
  );
}
WeatherHero.Temperature = WeatherHeroTemperature;

/** 큰 기온 옆의 작은 영하 기호·도 기호. 숫자 크기에 비례한 크기와 높이로 놓인다. */
function WeatherHeroTemperatureSymbol({
  fontSize,
  symbol,
  value,
}: {
  fontSize: number;
  symbol: { scale: number; top: number };
  value: string;
}) {
  return (
    <Text
      tone="onSky"
      weight="normal"
      style={{
        ...HERO_TEXT_SHADOW,
        marginTop: fontSize * symbol.top,
        fontSize: fontSize * symbol.scale,
        lineHeight: fontSize * symbol.scale,
        letterSpacing: 0,
      }}
    >
      {value}
    </Text>
  );
}
WeatherHero.TemperatureSymbol = WeatherHeroTemperatureSymbol;

/** 오늘 남은 시간 예보는 오늘 항목에만 있어 있을 때만 한 줄로 보여 준다. */
function WeatherHeroRestOfDay({ restOfDay }: { restOfDay: NonNullable<ForecastDay['restOfDay']> }) {
  const { t } = useTranslation('weather');
  return (
    <Text size="b4" align="center" className="mt-1 text-on-sky/[0.78]" style={HERO_TEXT_SHADOW}>
      {t('hero.restOfDay', {
        condition: t(getWeatherConditionLabelKey(restOfDay.condition)),
        chance: restOfDay.precipitationChance,
      })}
    </Text>
  );
}
WeatherHero.RestOfDay = WeatherHeroRestOfDay;

/** 30분 넘게 갱신되지 않은 데이터는 오류가 아니라 받은 시각만 조용히 알린다. */
function WeatherHeroStaleNotice({ fetchedAt, now }: { fetchedAt: Instant; now: Instant }) {
  const { t } = useTranslation('weather');
  const dateFormat = useDateFormatContext();
  return (
    <Text size="b4" align="center" className="mt-1 text-on-sky/[0.78]" style={HERO_TEXT_SHADOW}>
      {t('hero.stale', { relative: formatRelativeTimeLabel(fetchedAt, now, dateFormat) })}
    </Text>
  );
}
WeatherHero.StaleNotice = WeatherHeroStaleNotice;

function WeatherHeroLoading() {
  return (
    <VStack align="center" gap={4}>
      <TextSkeleton size="b4" className="w-16 opacity-40" />
      <TextSkeleton size="h1" className="w-32 opacity-40" />
      <TextSkeleton size="display" className="w-32 opacity-40" />
      <TextSkeleton size="t3" className="w-20 opacity-40" />
      <TextSkeleton size="t3" className="w-36 opacity-40" />
    </VStack>
  );
}
WeatherHero.Loading = WeatherHeroLoading;
