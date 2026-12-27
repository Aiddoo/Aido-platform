import { toInstant } from '@src/shared/date/instant';

import {
  createBriefingDto,
  createBriefingTodo,
  createHourlySeries,
  createRescheduleOptionDto,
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

  describe('옮길 시각 후보', () => {
    /** 서버가 할 일 1에 19시·21시를 후보로 고르고, 할 일 2에는 고르지 않는다 */
    const report = createWeatherReport({
      hourly: HOURLY,
      briefing: createBriefingDto({
        reason: 'rain',
        affectedTodoIds: [1, 2],
        rescheduleOptions: [
          {
            todoId: 1,
            options: [
              createRescheduleOptionDto('2026-11-02T10:00:00.000Z', { isRecommended: true }),
              createRescheduleOptionDto('2026-11-02T12:00:00.000Z'),
            ],
          },
        ],
      }),
    });
    const reschedule = WeatherReportPolicy.getReschedule(
      report,
      [
        createBriefingTodo({ id: 1, scheduledAt: toInstant('2026-11-02T07:30:00.000Z') }),
        createBriefingTodo({ id: 2, scheduledAt: toInstant('2026-11-02T08:30:00.000Z') }),
      ],
      { now: NOW, linkedTodoIds: [1, 2], linkedReason: 'rain' },
    );

    it.each([
      {
        title: '지나지 않은 후보가 있으면 옮길 수 있다',
        now: '2026-11-02T10:00:30.000Z',
        ids: [1],
      },
      { title: '후보가 모두 지나면 옮길 할 일이 없다', now: '2026-11-02T12:00:30.000Z', ids: [] },
    ])('$title', ({ now, ids }) => {
      // When
      const movable = WeatherReschedulePolicy.getMovableTodoIds(reschedule, toInstant(now));

      // Then
      expect(movable).toEqual(ids);
    });

    it('지난 선택을 바꿀 다음 후보는 그 할 일의 아직 지나지 않은 첫 서버 후보다', () => {
      // When
      const next = WeatherReschedulePolicy.findNextOption(
        reschedule,
        1,
        toInstant('2026-11-02T10:00:30.000Z'),
      );

      // Then
      expect(next?.startsAt).toBe('2026-11-02T12:00:00.000Z');
    });
  });
});
