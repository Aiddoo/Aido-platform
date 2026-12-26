import { toInstant } from '@src/shared/date/instant';

import {
  createBriefingDto,
  createBriefingTodo,
  createHourlySeries,
  createWeatherReport,
} from '../__tests__/weather-report.fixtures';
import { WeatherReportPolicy } from './weather-report.model';
import { WeatherReschedulePolicy } from './weather-reschedule.model';

/** 서울 15:26. 16~18시(07:00Z~09:00Z) 비, 나머지는 맑다. */
const NOW = toInstant('2026-11-02T06:26:00.000Z');
const HOURLY = createHourlySeries('2026-11-02T06:00:00.000Z', [10, 70, 80, 20, 10, 30, 10, 10, 60]);

describe('WeatherReschedulePolicy', () => {
  describe('getTodoIdsWithout', () => {
    /** 서버가 16:30 할 일 1과 17:30 할 일 2가 비와 겹친다고 본다 */
    const report = createWeatherReport({
      hourly: HOURLY,
      briefing: createBriefingDto({ reason: 'rain', affectedTodoIds: [1, 2] }),
    });
    const reschedule = WeatherReportPolicy.getReschedule(
      report,
      [
        createBriefingTodo({ id: 1, scheduledAt: toInstant('2026-11-02T07:30:00.000Z') }),
        createBriefingTodo({ id: 2, scheduledAt: toInstant('2026-11-02T08:30:00.000Z') }),
      ],
      { now: NOW, linkedTodoIds: [1, 2], linkedReason: 'rain' },
    );

    it('하나를 빼면 나머지 할 일만 서버 순서대로 남는다', () => {
      // When
      const remaining = WeatherReschedulePolicy.getTodoIdsWithout(reschedule, 1);

      // Then
      expect(remaining).toEqual([2]);
    });

    it('마지막 하나까지 빼면 옮길 할 일이 없다', () => {
      // Given
      const [onlyTodo] = reschedule.todos;
      const single = { ...reschedule, todos: onlyTodo == null ? [] : [onlyTodo] };

      // When
      const remaining = WeatherReschedulePolicy.getTodoIdsWithout(single, 1);

      // Then
      expect(remaining).toEqual([]);
    });
  });
});
