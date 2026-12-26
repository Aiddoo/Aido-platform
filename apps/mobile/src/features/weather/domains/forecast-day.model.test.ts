import { toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';

import { createForecastDay } from '../__tests__/weather-report.fixtures';
import { ForecastDayPolicy } from './forecast-day.model';

const SUNRISE = toInstant('2026-11-01T21:51:00.000Z');
const SUNSET = toInstant('2026-11-02T08:28:00.000Z');
const DAY = createForecastDay({ sunrise: SUNRISE, sunset: SUNSET });

describe('ForecastDayPolicy', () => {
  describe('getSunEvents', () => {
    it('일출·일몰이 모두 있으면 두 시각을 그대로 보여 준다', () => {
      // When
      const events = ForecastDayPolicy.getSunEvents(DAY, { isDaylightNow: true });

      // Then
      expect(events).toEqual({
        kind: 'regular',
        sunrise: SUNRISE,
        sunset: SUNSET,
      });
    });

    it.each([
      [true, 'polarDay'],
      [false, 'polarNight'],
    ] as const)('일출·일몰이 모두 없고 낮 여부가 %s이면 %s로 보여 준다', (isDaylightNow, kind) => {
      // Given
      const day = createForecastDay({ sunrise: null, sunset: null });

      // When
      const events = ForecastDayPolicy.getSunEvents(day, { isDaylightNow });

      // Then
      expect(events).toEqual({ kind });
    });

    it('일몰만 없는 날은 일출 시각만 남긴다', () => {
      // Given
      const day = createForecastDay({ sunrise: SUNRISE, sunset: null });

      // When
      const events = ForecastDayPolicy.getSunEvents(day, { isDaylightNow: true });

      // Then
      expect(events).toEqual({ kind: 'regular', sunrise: SUNRISE, sunset: null });
    });
  });

  describe('findNextSunEvent', () => {
    const tomorrow = createForecastDay({ sunrise: toInstant('2026-11-02T21:52:00.000Z') });

    it.each([
      { now: '2026-11-01T20:00:00.000Z', kind: 'sunrise' },
      { now: SUNRISE, kind: 'sunset' },
      { now: '2026-11-02T06:00:00.000Z', kind: 'sunset' },
      { now: SUNSET, kind: 'sunriseTomorrow' },
      { now: '2026-11-02T10:00:00.000Z', kind: 'sunriseTomorrow' },
    ] as const)('$now에는 아직 오지 않은 가장 가까운 해 일정이 $kind다', ({ now, kind }) => {
      // When
      const event = ForecastDayPolicy.findNextSunEvent(DAY, tomorrow, toInstant(now));

      // Then
      expect(event?.kind).toBe(kind);
    });

    it('일몰 뒤 내일 예보가 없으면 null이다', () => {
      // Given
      const afterSunset = toInstant('2026-11-02T10:00:00.000Z');

      // When
      const event = ForecastDayPolicy.findNextSunEvent(DAY, null, afterSunset);

      // Then
      expect(event).toBeNull();
    });
  });

  describe('findDaylightDuration', () => {
    it('일출부터 일몰까지를 시간·분으로 나눈다', () => {
      // When
      const duration = ForecastDayPolicy.findDaylightDuration(DAY);

      // Then
      // 06:51~17:28(서울)이라 10시간 37분이다
      expect(duration).toEqual({ hours: 10, minutes: 37 });
    });

    it.each([
      { sunset: '2026-11-02T07:51:29.000Z', expected: { hours: 10, minutes: 0 } },
      { sunset: '2026-11-02T07:51:30.000Z', expected: { hours: 10, minutes: 1 } },
    ])('초는 반올림해 $sunset에 지면 $expected.minutes분이다', ({ sunset, expected }) => {
      // Given
      const day = createForecastDay({ sunrise: SUNRISE, sunset: toInstant(sunset) });

      // When
      const duration = ForecastDayPolicy.findDaylightDuration(day);

      // Then
      expect(duration).toEqual(expected);
    });

    it.each([
      { missing: '일출', sunEvents: { sunrise: null, sunset: SUNSET } },
      { missing: '일몰', sunEvents: { sunrise: SUNRISE, sunset: null } },
    ])('$missing을 모르면 낮 길이가 없다', ({ sunEvents }) => {
      // Given
      const day = createForecastDay(sunEvents);

      // When
      const duration = ForecastDayPolicy.findDaylightDuration(day);

      // Then
      expect(duration).toBeNull();
    });
  });

  describe('findDayAfter', () => {
    const daily = ['2026-11-02', '2026-11-03', '2026-11-04'].map((date) =>
      createForecastDay({ date: createDateKey(date) }),
    );

    it('오늘 다음 날짜의 예보를 찾는다', () => {
      // When
      const day = ForecastDayPolicy.findDayAfter(daily, createDateKey('2026-11-02'));

      // Then
      expect(day?.date).toBe('2026-11-03');
    });

    it('오늘 다음 날짜 중 가장 이른 예보를 찾는다', () => {
      // When
      const day = ForecastDayPolicy.findDayAfter(daily, createDateKey('2026-11-03'));

      // Then
      expect(day?.date).toBe('2026-11-04');
    });

    it('예보 범위의 마지막 날이면 null이다', () => {
      // When
      const day = ForecastDayPolicy.findDayAfter(daily, createDateKey('2026-11-04'));

      // Then
      expect(day).toBeNull();
    });
  });

  describe('findNextFullMoon', () => {
    it('오늘 뒤 처음 오는 보름달 날짜를 찾는다', () => {
      // Given
      // 오늘 하현, 사흘 뒤와 닷새 뒤 보름
      const daily = [
        createForecastDay({ date: createDateKey('2026-11-02'), moonPhase: 'THIRD_QUARTER' }),
        createForecastDay({ date: createDateKey('2026-11-05'), moonPhase: 'FULL' }),
        createForecastDay({ date: createDateKey('2026-11-07'), moonPhase: 'FULL' }),
      ];

      // When
      const fullMoonDate = ForecastDayPolicy.findNextFullMoon(daily, createDateKey('2026-11-02'));

      // Then
      expect(fullMoonDate).toBe('2026-11-05');
    });

    it('예보 범위에 보름달이 없으면 null이다', () => {
      // Given
      const daily = [createForecastDay({ moonPhase: 'THIRD_QUARTER' })];

      // When
      const fullMoonDate = ForecastDayPolicy.findNextFullMoon(daily, createDateKey('2026-11-02'));

      // Then
      expect(fullMoonDate).toBeNull();
    });
  });
});
