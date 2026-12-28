import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';

import { createWeatherAlert } from '../__tests__/weather-report.fixtures';
import { WeatherAlertPolicy } from './weather-alert.model';

const NOW = toInstant('2026-11-02T06:26:00.000Z');
const ONE_MS_BEFORE = fromEpochMs(toEpochMs(NOW) - 1);

describe('WeatherAlertPolicy', () => {
  describe('isInEffect', () => {
    it.each([
      { scenario: '발효 시각 1ms 전', now: ONE_MS_BEFORE, expected: false },
      { scenario: '발효 시각이 되는 순간', now: NOW, expected: true },
    ])('$scenario에 발효 중인지는 $expected다', ({ now, expected }) => {
      // Given
      const alert = createWeatherAlert({ effectiveAt: NOW });

      // When
      const isInEffect = WeatherAlertPolicy.isInEffect(alert, now);

      // Then
      expect(isInEffect).toBe(expected);
    });
  });

  describe('getActive', () => {
    it.each([
      { scenario: '만료 시각 1ms 전에는 남기고', now: ONE_MS_BEFORE, expected: ['alert'] },
      { scenario: '만료 시각이 되는 순간에는 빼고', now: NOW, expected: [] },
    ])('$scenario 목록은 $expected다', ({ now, expected }) => {
      // Given
      const alert = createWeatherAlert({ expiresAt: NOW });

      // When
      const active = WeatherAlertPolicy.getActive([alert], now);

      // Then
      expect(active.map(({ id }) => id)).toEqual(expected);
    });
  });
});
