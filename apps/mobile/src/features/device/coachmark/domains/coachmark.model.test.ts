import { CoachmarkPolicy } from './coachmark.model';

describe('CoachmarkPolicy', () => {
  describe('isCompleted', () => {
    it.each([
      { title: '끝낸 기록이 없으면 끝내지 않은 것이다', completedAt: null, expected: false },
      {
        title: '한 번 끝냈으면 기간과 상관없이 끝낸 것이다',
        completedAt: '2026-01-01T00:00:00.000Z',
        expected: true,
      },
      { title: '원문이 시각이 아니어도 키가 있으면 끝낸 것이다', completedAt: '', expected: true },
    ])('$title', ({ completedAt, expected }) => {
      // When
      const result = CoachmarkPolicy.isCompleted({ kind: 'friend-strip', completedAt });

      // Then
      expect(result).toBe(expected);
    });
  });
});
