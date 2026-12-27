import type { WeatherCondition } from '@aido/api/vocabulary';
import { match, P } from 'ts-pattern';

/** 날씨 상태를 그리는 그림 */
export type WeatherGlyph =
  | 'sun'
  | 'moon'
  | 'partlyCloudy'
  | 'cloudy'
  | 'fog'
  | 'wind'
  | 'rain'
  | 'thunder'
  | 'snow';

type ConditionIcon =
  | 'clear'
  | 'partlyCloudy'
  | 'cloudy'
  | 'fog'
  | 'wind'
  | 'rain'
  | 'thunder'
  | 'snow';

const CONDITION_ICONS = {
  CLEAR: 'clear',
  MOSTLY_CLEAR: 'clear',
  HOT: 'clear',
  PARTLY_CLOUDY: 'partlyCloudy',
  MOSTLY_CLOUDY: 'partlyCloudy',
  CLOUDY: 'cloudy',
  FRIGID: 'cloudy',
  FOGGY: 'fog',
  HAZY: 'fog',
  WINDY: 'wind',
  DRIZZLE: 'rain',
  RAIN: 'rain',
  HEAVY_RAIN: 'rain',
  THUNDERSTORMS: 'thunder',
  SLEET: 'snow',
  SNOW: 'snow',
  HEAVY_SNOW: 'snow',
  HAIL: 'snow',
} satisfies Record<WeatherCondition, ConditionIcon>;

/** 밤에는 해 대신 달을 그린다. 구름 조금 낀 밤도 하늘이 대체로 열려 있어 달로 보여 준다. */
export function getWeatherGlyph({
  condition,
  isDaylight,
}: {
  condition: WeatherCondition;
  isDaylight: boolean;
}): WeatherGlyph {
  return match([CONDITION_ICONS[condition], isDaylight] as const)
    .with(['clear', true], () => 'sun' as const)
    .with(['partlyCloudy', true], () => 'partlyCloudy' as const)
    .with(['clear', false], ['partlyCloudy', false], () => 'moon' as const)
    .with(
      [P.union('cloudy', 'fog', 'wind', 'rain', 'thunder', 'snow'), P.boolean],
      ([icon]) => icon,
    )
    .exhaustive();
}

/** 세로 레일의 네이티브 버튼은 SF Symbol로 그려야 옆의 검색·종과 굵기가 같다 */
const WEATHER_SYMBOLS = {
  sun: 'sun.max',
  moon: 'moon.stars',
  partlyCloudy: 'cloud.sun',
  cloudy: 'cloud',
  fog: 'cloud.fog',
  wind: 'wind',
  rain: 'cloud.rain',
  thunder: 'cloud.bolt',
  snow: 'cloud.snow',
} as const satisfies Record<WeatherGlyph, string>;

export function getWeatherSymbol(sky: { condition: WeatherCondition; isDaylight: boolean }) {
  return WEATHER_SYMBOLS[getWeatherGlyph(sky)];
}
