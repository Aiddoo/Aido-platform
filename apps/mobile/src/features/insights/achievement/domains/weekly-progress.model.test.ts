import { createDateKey } from '@src/testing/date-key';

import { createWeeklyProgress, WeeklyProgressPolicy } from './weekly-progress.model';

const SUNDAY = createDateKey('2026-11-22');

describe('createWeeklyProgress', () => {
  it('할 일이 있는 날들의 수를 한 주로 더한다', () => {
    // When
    const progress = createWeeklyProgress({
      endDate: SUNDAY,
      days: [
        { totalTodos: 4, completedTodos: 3 },
        { totalTodos: 2, completedTodos: 2 },
      ],
    });

    // Then
    expect(progress).toEqual({ endDate: SUNDAY, totalTodos: 6, completedTodos: 5 });
  });
});

describe('WeeklyProgressPolicy', () => {
  describe('getNextGoal', () => {
    it.each([
      { completedTodos: 0, totalTodos: 0, expected: { type: 'noTodos' } },
      {
        completedTodos: 7,
        totalTodos: 10,
        expected: { type: 'next', badgeType: 'almost', remainingCount: 2 },
      },
      {
        completedTodos: 9,
        totalTodos: 10,
        expected: { type: 'next', badgeType: 'perfect', remainingCount: 1 },
      },
      // 77/86은 89.5%지만 서버는 반올림한 90%로 배지를 정한다
      {
        completedTodos: 77,
        totalTodos: 86,
        expected: { type: 'next', badgeType: 'perfect', remainingCount: 9 },
      },
      // 할 일이 적어 모두 끝내야만 90%가 되는 주
      {
        completedTodos: 1,
        totalTodos: 4,
        expected: { type: 'next', badgeType: 'perfect', remainingCount: 3 },
      },
      { completedTodos: 10, totalTodos: 10, expected: { type: 'allDone' } },
    ])(
      '$totalTodos개 중 $completedTodos개를 끝냈으면 $expected.type이다',
      ({ expected, ...counts }) => {
        // When
        const goal = WeeklyProgressPolicy.getNextGoal({ endDate: SUNDAY, ...counts });

        // Then
        expect(goal).toEqual(expected);
      },
    );
  });

  describe('getGoalTodos', () => {
    it.each([
      { completedTodos: 25, totalTodos: 34, expected: 31 },
      { completedTodos: 9, totalTodos: 10, expected: 10 },
      { completedTodos: 10, totalTodos: 10, expected: 10 },
    ])(
      '$totalTodos개 중 $completedTodos개를 끝냈으면 막대는 $expected개까지 센다',
      ({ expected, ...counts }) => {
        // When
        const goalTodos = WeeklyProgressPolicy.getGoalTodos({ endDate: SUNDAY, ...counts });

        // Then
        expect(goalTodos).toBe(expected);
      },
    );
  });

  describe('getDaysLeft', () => {
    it.each([
      { today: '2026-11-16', expected: 6 },
      { today: '2026-11-22', expected: 0 },
    ])('$today에는 $expected일 남았다', ({ today, expected }) => {
      // Given
      const progress = { endDate: SUNDAY, totalTodos: 1, completedTodos: 0 };

      // When
      const daysLeft = WeeklyProgressPolicy.getDaysLeft(progress, createDateKey(today));

      // Then
      expect(daysLeft).toBe(expected);
    });
  });
});
