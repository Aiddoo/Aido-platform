import {
  weatherBriefingSchema as weatherBriefingDtoSchema,
  weatherHourlyForecastSchema,
  weatherReportSchema as weatherReportDtoSchema,
  weatherRescheduleOptionSchema as weatherRescheduleOptionDtoSchema,
} from '@aido/api/contracts/weather/v2';
import type { WeatherRescheduleReason } from '@aido/api/vocabulary';
import { HOUR_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, toInstant } from '@src/shared/date/instant';
import { defineFixture } from '@src/testing/fixture';

import { airQualitySchema } from '../domains/air-quality.model';
import { currentWeatherSchema } from '../domains/current-weather.model';
import { forecastDaySchema } from '../domains/forecast-day.model';
import { type ForecastHour, forecastHourSchema } from '../domains/forecast-hour.model';
import { weatherAlertSchema } from '../domains/weather-alert.model';
import {
  weatherAffectedTodoSchema,
  type WeatherBriefingTodo,
  type WeatherForecastTodo,
} from '../domains/weather-briefing.model';
import {
  weatherReportBriefingSchema,
  weatherRescheduleOptionSchema,
} from '../domains/weather-report-briefing.model';
import { weatherReportSchema } from '../domains/weather-report.model';

const FORECAST_HOUR = {
  startsAt: '2026-11-02T06:00:00.000Z',
  condition: 'CLOUDY',
  isDaylight: true,
  temperature: 12.4,
  apparentTemperature: 9.1,
  uvIndex: 1,
  precipitationChance: 10,
  precipitationAmount: 0,
  precipitationType: 'NONE',
} as const;

export const createForecastHour = defineFixture(forecastHourSchema, FORECAST_HOUR);

const createHourlyForecastDto = defineFixture(weatherHourlyForecastSchema, {
  ...FORECAST_HOUR,
  humidity: 70,
  windSpeed: 3.2,
  windDirection: 315,
});

function createHourlyDefaults(rows: readonly Partial<ForecastHour>[], startsAt: string) {
  const start = Date.parse(startsAt);
  return rows.map((row, index) => ({
    startsAt: fromEpochMs(start + index * HOUR_MS),
    ...row,
  }));
}

export function createHourlyForecasts(
  rows: readonly Partial<ForecastHour>[],
  startsAt: string = FORECAST_HOUR.startsAt,
) {
  return createHourlyDefaults(rows, startsAt).map(createForecastHour);
}

function createHourlyForecastDtos(rows: readonly Partial<ForecastHour>[]) {
  return createHourlyDefaults(rows, FORECAST_HOUR.startsAt).map(createHourlyForecastDto);
}

const LOGO_BASE_URL = 'https://weatherkit.apple.com/assets/branding/ko/Apple_Weather';

const ATTRIBUTION = {
  serviceName: 'Apple Weather',
  legalPageUrl: 'https://developer.apple.com/weatherkit/data-source-attribution/',
  logo: {
    light: {
      '1x': `${LOGO_BASE_URL}_blk_ko_1X_090122.png`,
      '2x': `${LOGO_BASE_URL}_blk_ko_2X_090122.png`,
      '3x': `${LOGO_BASE_URL}_blk_ko_3X_090122.png`,
    },
    dark: {
      '1x': `${LOGO_BASE_URL}_wht_ko_1X_090122.png`,
      '2x': `${LOGO_BASE_URL}_wht_ko_2X_090122.png`,
      '3x': `${LOGO_BASE_URL}_wht_ko_3X_090122.png`,
    },
  },
};

export const createAttribution = defineFixture(weatherReportSchema.shape.attribution, ATTRIBUTION);

const REPORT_BRIEFING = { reason: null, affectedTodoIds: [], rescheduleOptions: [] };

export const createReportBriefing = defineFixture(weatherReportBriefingSchema, REPORT_BRIEFING);
export const createBriefingDto = defineFixture(weatherBriefingDtoSchema, REPORT_BRIEFING);

const RESCHEDULE_OPTION = {
  startsAt: '2026-11-02T10:00:00.000Z',
  precipitationChance: 10,
  apparentTemperature: 9.1,
  isRecommended: false,
};

export const createRescheduleOption = defineFixture(
  weatherRescheduleOptionSchema,
  RESCHEDULE_OPTION,
);

const rescheduleOptionDto = defineFixture(weatherRescheduleOptionDtoSchema, RESCHEDULE_OPTION);

export function createRescheduleOptionDto(
  startsAt: string,
  overrides: Parameters<typeof rescheduleOptionDto>[0] = {},
) {
  return rescheduleOptionDto({ startsAt, ...overrides });
}

/** 서버가 그 할 일들이 날씨와 겹친다고 판단한 브리핑. 할 일마다 같은 옮길 시각 후보를 준다 */
export function createAffectedBriefingDto(
  todos: readonly { id: number }[],
  reason: WeatherRescheduleReason,
  options: ReturnType<typeof createRescheduleOptionDto>[],
) {
  return createBriefingDto({
    reason,
    affectedTodoIds: todos.map((todo) => todo.id),
    rescheduleOptions: todos.map((todo) => ({ todoId: todo.id, options })),
  });
}

const CURRENT_WEATHER = {
  condition: 'CLOUDY',
  isDaylight: true,
  temperature: 12.4,
  apparentTemperature: 9.1,
  dewPoint: 10.5,
  humidity: 88,
  cloudCover: 100,
  uvIndex: 1,
  windSpeed: 4.6,
  windGust: 9.2,
  windDirection: 315,
  visibility: 8000,
  pressure: 1012.3,
  pressureTrend: 'FALLING',
  precipitationIntensity: 0,
} as const;

export const createCurrentWeather = defineFixture(currentWeatherSchema, CURRENT_WEATHER);

const FORECAST_DAY = {
  date: '2026-11-02',
  condition: 'CLOUDY',
  temperatureMin: 8,
  temperatureMax: 14,
  precipitationChance: 20,
  precipitationAmount: 0,
  uvIndexMax: 2,
  windSpeedMax: 6.1,
  windGustMax: 11.4,
  sunrise: '2026-11-01T21:51:00.000Z',
  sunset: '2026-11-02T08:28:00.000Z',
  moonPhase: 'THIRD_QUARTER',
  moonrise: null,
  moonset: '2026-11-02T04:50:15.000Z',
  restOfDay: null,
  daytime: null,
  overnight: null,
} as const;

export const createForecastDay = defineFixture(forecastDaySchema, FORECAST_DAY);

export const createWeatherAlert = defineFixture(weatherAlertSchema, {
  id: 'alert',
  title: '호우주의보',
  severity: 'MODERATE',
  source: '기상청',
  areaName: '서울',
  effectiveAt: '2026-11-02T05:00:00.000Z',
  expiresAt: '2026-11-02T12:00:00.000Z',
  detailsUrl: 'https://example.com/alert',
});

const REPORT = {
  location: { latitude: 37.5636, longitude: 126.9976, timezone: 'Asia/Seoul' },
  current: CURRENT_WEATHER,
  nextHour: null,
  daily: [FORECAST_DAY],
  alerts: [],
  airQuality: { pm10: 32, pm25: 18, source: 'AIRKOREA' } as const,
  attribution: ATTRIBUTION,
  fetchedAt: '2026-11-02T06:20:00.000Z',
  expiresAt: '2026-11-02T06:50:00.000Z',
  briefing: REPORT_BRIEFING,
  headline: { kind: 'calm' } as const,
};

const DRY = { precipitationChance: 10 };
const DEFAULT_HOURS = [DRY, DRY, DRY, DRY];

export const createWeatherReport = defineFixture(weatherReportSchema, {
  ...REPORT,
  hourly: createHourlyForecasts(DEFAULT_HOURS),
});

export const createWeatherReportDto = defineFixture(weatherReportDtoSchema, {
  ...REPORT,
  current: { ...CURRENT_WEATHER, observedAt: '2026-11-02T06:26:00.000Z' },
  hourly: createHourlyForecastDtos(DEFAULT_HOURS),
  daily: [{ ...FORECAST_DAY, precipitationType: 'NONE', snowfallAmount: 0 }],
  attribution: { ...ATTRIBUTION, provider: 'APPLE_WEATHER' },
});

const SEOUL_HOURS = [
  DRY,
  { precipitationChance: 70, precipitationType: 'RAIN' },
  { precipitationChance: 80, precipitationType: 'RAIN' },
  { precipitationChance: 20 },
  DRY,
] as const;

export function createSeoulReport() {
  return createWeatherReport({ hourly: createHourlyForecasts(SEOUL_HOURS) });
}

export function createSeoulReportDto() {
  return createWeatherReportDto({ hourly: createHourlyForecastDtos(SEOUL_HOURS) });
}

export function createBriefingHours() {
  return createHourlyForecasts([
    ...SEOUL_HOURS,
    { precipitationChance: 30 },
    DRY,
    DRY,
    { precipitationChance: 60, precipitationType: 'RAIN' },
  ]);
}

export function createRescheduleHoursDto() {
  return createHourlyForecastDtos([...SEOUL_HOURS, DRY]);
}

const RAIN_PERIOD = {
  condition: 'PRECIPITATION',
  precipitationType: 'RAIN',
  startsAt: '2026-11-02T06:43:00.000Z',
  endsAt: null,
} as const;

const FIRST_MINUTE = { startsAt: '2026-11-02T06:26:00.000Z', precipitationIntensity: 0 };
const LAST_MINUTE = { startsAt: '2026-11-02T07:25:00.000Z', precipitationIntensity: 2 };
const nextHourSchema = weatherReportSchema.shape.nextHour.unwrap();

export const createNextHourPeriod = defineFixture(
  nextHourSchema.shape.periods.element,
  RAIN_PERIOD,
);
export const createNextHour = defineFixture(nextHourSchema, {
  periods: [RAIN_PERIOD],
  minutes: [FIRST_MINUTE, LAST_MINUTE],
});

const TOKYO = {
  location: { latitude: 35.6812, longitude: 139.7671, timezone: 'Asia/Tokyo' },
  alerts: [
    {
      id: 'jma-heavy-rain',
      title: '大雨注意報',
      severity: 'MODERATE' as const,
      source: 'JMA',
      areaName: null,
      effectiveAt: '2026-11-02T05:00:00.000Z',
      expiresAt: '2026-11-02T12:00:00.000Z',
      detailsUrl: 'https://example.com/jma',
    },
  ],
};
const TOKYO_HOURS = [
  { precipitationChance: 30 },
  { precipitationChance: 80, precipitationType: 'RAIN' },
  { precipitationChance: 20 },
  DRY,
] as const;

export const createTokyoReport = defineFixture(weatherReportSchema, {
  ...createWeatherReport(),
  ...TOKYO,
  nextHour: createNextHour(),
  hourly: createHourlyForecasts(TOKYO_HOURS),
});

export const createTokyoReportDto = defineFixture(weatherReportDtoSchema, {
  ...createWeatherReportDto(),
  ...TOKYO,
  nextHour: {
    periods: [{ ...RAIN_PERIOD, precipitationChance: 80, precipitationIntensity: 2.4 }],
    minutes: [
      { ...FIRST_MINUTE, precipitationChance: 10 },
      { ...LAST_MINUTE, precipitationChance: 80 },
    ],
  },
  hourly: createHourlyForecastDtos(TOKYO_HOURS),
});

export const createAirQuality = defineFixture(airQualitySchema, {
  pm10: null,
  pm25: null,
  source: 'AIRKOREA',
});

export function createForecastTodo(
  overrides: Partial<WeatherForecastTodo> = {},
): WeatherForecastTodo {
  const hour = createForecastHour();
  return {
    todoId: 1,
    title: '산책',
    category: { id: 1, name: '운동', color: '#FF9500', icon: null },
    // 기본 예보 첫 칸(서울 15시)이다
    localTime: '15:00',
    scheduledAt: hour.startsAt,
    completed: false,
    priority: 'NONE',
    subTodoProgress: null,
    hour,
    ...overrides,
  };
}

export const createAffectedTodo = defineFixture(weatherAffectedTodoSchema, {
  ...createForecastTodo(),
  rescheduleOptions: [],
});

export function createBriefingTodo(
  overrides: Partial<WeatherBriefingTodo> = {},
): WeatherBriefingTodo {
  return {
    id: 1,
    title: '산책',
    category: { id: 1, name: '운동', color: '#FF9500', icon: null },
    localTime: '16:30',
    scheduledAt: toInstant('2026-11-02T07:30:00.000Z'),
    completed: false,
    priority: 'NONE',
    subTodoProgress: null,
    ...overrides,
  };
}
