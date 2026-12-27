import { toInstant } from '@src/shared/date/instant';

import { createCatBadge } from '../__tests__/achievement.fixtures';
import {
  calculateProgressRatio,
  calculateRemainingCount,
  type CatBadge,
  CatBadgePolicy,
} from './cat-badge.model';

const FIRST_MONDAY = toInstant('2026-11-01T15:00:00.000Z');
const NEXT_MONDAY = toInstant('2026-11-08T15:00:00.000Z');

describe('calculateRemainingCount', () => {
  it.each([
    { currentCount: 3, expected: 1 },
    { currentCount: 4, expected: 0 },
    { currentCount: 5, expected: 0 },
  ])('목표 4에서 $currentCount을 세었으면 $expected 남았다', ({ currentCount, expected }) => {
    // When
    const remainingCount = calculateRemainingCount({ targetCount: 4, currentCount });

    // Then
    expect(remainingCount).toBe(expected);
  });
});

describe('calculateProgressRatio', () => {
  it.each([
    { currentCount: 0, expected: 0 },
    { currentCount: 3, expected: 0.75 },
    { currentCount: 4, expected: 1 },
    { currentCount: 5, expected: 1 },
  ])('목표 4에서 $currentCount을 세었으면 $expected다', ({ currentCount, expected }) => {
    // When
    const progressRatio = calculateProgressRatio({ targetCount: 4, currentCount });

    // Then
    expect(progressRatio).toBe(expected);
  });
});

describe('CatBadgePolicy', () => {
  it('연속이 끊겨 센 수가 목표보다 적어도 만난 고양이는 만난 것이고 남은 수가 없다', () => {
    // Given
    const badge = createCatBadge({
      goalType: 'STREAK_WEEKS',
      targetCount: 4,
      currentCount: 1,
      achievedAt: FIRST_MONDAY,
    });

    // When
    const result = {
      isAchieved: CatBadgePolicy.isAchieved(badge),
      remainingCount: CatBadgePolicy.getRemainingCount(badge),
      achievedIds: CatBadgePolicy.getAchievedIds([badge, createCatBadge()]),
    };

    // Then
    expect(result).toEqual({ isAchieved: true, remainingCount: 0, achievedIds: ['scottish_fold'] });
  });

  describe('findNearest', () => {
    it('남은 수가 아니라 채운 비율이 가장 높은 고양이를 고른다', () => {
      // Given
      const halfway = createCatBadge({ id: 'orange_tabby', targetCount: 2, currentCount: 1 });
      const almostThere = createCatBadge({ id: 'white_cat', targetCount: 100, currentCount: 90 });

      // When
      const nearest = CatBadgePolicy.findNearest([halfway, almostThere]);

      // Then
      expect(nearest).toBe(almostThere);
    });

    it('만난 고양이는 빼고, 채운 비율이 같으면 앞의 고양이를 고른다', () => {
      // Given
      const achieved = createCatBadge({ id: 'default', achievedAt: FIRST_MONDAY });
      const first = createCatBadge({ id: 'black_cat' });
      const second = createCatBadge({ id: 'siamese' });

      // When
      const nearest = CatBadgePolicy.findNearest([achieved, first, second]);

      // Then
      expect(nearest).toBe(first);
    });

    it.each([
      { name: '배지가 없으면', badges: [] },
      { name: '모두 만났으면', badges: [createCatBadge({ achievedAt: FIRST_MONDAY })] },
    ])('$name null이다', ({ badges }) => {
      // When
      const nearest = CatBadgePolicy.findNearest(badges);

      // Then
      expect(nearest).toBeNull();
    });
  });

  describe('getNewlyAchieved', () => {
    it('축하하지 않은 만난 고양이만 최근 순으로 주고, 같은 순간이면 받은 차례를 지킨다', () => {
      // Given
      const badges = [
        createCatBadge({ id: 'default', achievedAt: FIRST_MONDAY }),
        createCatBadge({ id: 'orange_tabby', achievedAt: FIRST_MONDAY }),
        createCatBadge({ id: 'scottish_fold', achievedAt: NEXT_MONDAY }),
        createCatBadge({ id: 'black_cat', achievedAt: NEXT_MONDAY }),
        createCatBadge({ id: 'white_cat' }),
      ];

      // When
      const newlyAchieved = CatBadgePolicy.getNewlyAchieved(badges, ['default']);

      // Then
      expect(newlyAchieved.map(({ id }) => id)).toEqual([
        'scottish_fold',
        'black_cat',
        'orange_tabby',
      ]);
    });
  });

  describe('getCelebration', () => {
    it.each<{
      name: string;
      achievedIds: CatBadge['id'][];
      celebratedIds: CatBadge['id'][] | null;
      expected: { type: string; ids: CatBadge['id'][] };
    }>([
      {
        name: '본 기록이 없고 만난 고양이도 없으면 알리지 않는다',
        achievedIds: [],
        celebratedIds: null,
        expected: { type: 'none', ids: [] },
      },
      {
        name: '본 기록이 없고 만난 고양이가 딱 하나면 첫 고양이라 축하한다',
        achievedIds: ['default'],
        celebratedIds: null,
        expected: { type: 'celebrate', ids: ['default'] },
      },
      {
        name: '본 기록이 없고 만난 고양이가 둘 이상이면 축하하지 않고 알리기만 한다',
        achievedIds: ['default', 'orange_tabby'],
        celebratedIds: null,
        expected: { type: 'catchUp', ids: ['default', 'orange_tabby'] },
      },
      {
        name: '본 기록이 빈 목록이면 둘을 한꺼번에 만나도 함께 축하한다',
        achievedIds: ['default', 'orange_tabby'],
        celebratedIds: [],
        expected: { type: 'celebrate', ids: ['default', 'orange_tabby'] },
      },
      {
        name: '본 기록이 있고 한 마리를 새로 만났으면 그 고양이만 축하한다',
        achievedIds: ['default', 'orange_tabby', 'scottish_fold'],
        celebratedIds: ['default', 'orange_tabby'],
        expected: { type: 'celebrate', ids: ['scottish_fold'] },
      },
      {
        name: '만난 고양이를 모두 알렸으면 다시 알리지 않는다',
        achievedIds: ['default', 'orange_tabby'],
        celebratedIds: ['default', 'orange_tabby'],
        expected: { type: 'none', ids: [] },
      },
    ])('$name', ({ achievedIds, celebratedIds, expected }) => {
      // Given
      const badges = [
        ...achievedIds.map((id) => createCatBadge({ id, achievedAt: FIRST_MONDAY })),
        createCatBadge({ id: 'white_cat' }),
      ];

      // When
      const celebration = CatBadgePolicy.getCelebration(badges, celebratedIds);

      // Then
      expect({
        type: celebration.type,
        ids: celebration.type === 'none' ? [] : celebration.badges.map(({ id }) => id),
      }).toEqual(expected);
    });
  });
});
