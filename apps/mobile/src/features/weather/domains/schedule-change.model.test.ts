import { toInstant } from '@src/shared/date/instant';

import {
  createBriefingDto,
  createRescheduleOptionDto,
  createWeatherReport,
} from '../__tests__/weather-report.fixtures';
import { ScheduleChangePolicy } from './schedule-change.model';
import { filterByUpcomingOption } from './weather-report-briefing.model';

describe('ScheduleChangePolicy', () => {
  describe('getTargets', () => {
    const changes = [
      { todoId: 12, startsAt: toInstant('2026-11-02T10:00:00.000Z') },
      { todoId: 15, startsAt: toInstant('2026-11-02T12:00:00.000Z') },
    ];

    it('고르는 사이 지워진 할 일은 옮기지 않는다', () => {
      // Given
      // 15번은 목록에서 사라졌다
      const todos = [{ id: 12, completed: false }];

      // When
      const targets = ScheduleChangePolicy.getTargets(changes, todos);

      // Then
      expect(targets).toEqual([{ ...changes[0], todo: todos[0] }]);
    });

    it('고르는 사이 완료한 할 일은 옮기지 않는다', () => {
      // Given
      const todos = [
        { id: 12, completed: true },
        { id: 15, completed: false },
      ];

      // When
      const targets = ScheduleChangePolicy.getTargets(changes, todos);

      // Then
      expect(targets.map(({ todo }) => todo.id)).toEqual([15]);
    });

    it('자정이 지나 오늘 목록에 없는 할 일만 남았으면 옮길 것이 없다', () => {
      // When
      const targets = ScheduleChangePolicy.getTargets(changes, [{ id: 99, completed: false }]);

      // Then
      expect(targets).toEqual([]);
    });
  });

  describe('getExpired', () => {
    it('고르는 사이 정시를 넘겨 지난 시각이 된 변경만 가려낸다', () => {
      // Given
      const changes = [
        { todoId: 12, startsAt: toInstant('2026-11-02T07:00:00.000Z') },
        { todoId: 15, startsAt: toInstant('2026-11-02T09:00:00.000Z') },
      ];

      // When
      const expired = ScheduleChangePolicy.getExpired(
        changes,
        toInstant('2026-11-02T07:00:30.000Z'),
      );

      // Then
      expect(expired.map(({ todoId }) => todoId)).toEqual([12]);
    });

    it('아직 오지 않은 시각이면 아무것도 가려내지 않는다', () => {
      // When
      const expired = ScheduleChangePolicy.getExpired(
        [{ todoId: 12, startsAt: toInstant('2026-11-02T08:00:00.000Z') }],
        toInstant('2026-11-02T07:59:59.000Z'),
      );

      // Then
      expect(expired).toEqual([]);
    });
  });

  describe('getExpired·filterByUpcomingOption 정각 경계', () => {
    const STARTS_AT = '2026-11-02T08:00:00.000Z';
    const options =
      createWeatherReport({
        briefing: createBriefingDto({
          reason: 'rain',
          affectedTodoIds: [12],
          rescheduleOptions: [{ todoId: 12, options: [createRescheduleOptionDto(STARTS_AT)] }],
        }),
      }).briefing?.rescheduleOptions[0]?.options ?? [];
    const change = { todoId: 12, startsAt: toInstant(STARTS_AT) };

    it.each([
      { name: '1ms 전', now: '2026-11-02T07:59:59.999Z', isUpcoming: true, isExpired: false },
      { name: '정확히 그 시각', now: STARTS_AT, isUpcoming: false, isExpired: true },
      { name: '1ms 뒤', now: '2026-11-02T08:00:00.001Z', isUpcoming: false, isExpired: true },
    ])(
      '후보 시각의 $name이면 후보는 남는지 $isUpcoming, 선택은 지났는지 $isExpired',
      ({ now, isUpcoming, isExpired }) => {
        // When
        const upcoming = options.filter((option) => filterByUpcomingOption(option, toInstant(now)));
        const expired = ScheduleChangePolicy.getExpired([change], toInstant(now));

        // Then
        expect(upcoming.length === 1).toBe(isUpcoming);
        expect(expired.length === 1).toBe(isExpired);
      },
    );
  });
});
