import {
  catBadgeListResponseSchema,
  catBadgeSchema as catBadgeDtoSchema,
} from '@aido/api/contracts/cat-badge/v1';
import {
  weeklyAchievementDetailResponseSchema,
  weeklyAchievementListResponseSchema,
} from '@aido/api/contracts/weekly-achievement/v1';
import { defineFixture } from '@src/testing/fixture';

import { catBadgeSchema } from '../domains/cat-badge.model';

/** GET /v1/weekly-achievements/{year}/{week} 응답. 2026년 47주(11월 16~22일)를 모두 끝냈다 */
export const createWeeklyAchievementDto = defineFixture(weeklyAchievementDetailResponseSchema, {
  id: 47,
  year: 2026,
  week: 47,
  weekLabel: '11월 3주차',
  dateRange: { startDate: '2026-11-16', endDate: '2026-11-22' },
  totalTodos: 10,
  completedTodos: 10,
  completionRate: 100,
  achievedAt: '2026-11-22T15:00:00.000Z',
});

/** GET /v1/weekly-achievements 응답 한 쪽. 기본은 마지막 쪽이다 */
export const createWeeklyAchievementListDto = defineFixture(weeklyAchievementListResponseSchema, {
  items: [createWeeklyAchievementDto()],
  pagination: { nextCursor: null, hasNext: false, size: 20 },
  summary: { totalWeeks: 1, perfectWeeks: 1, currentStreak: 1, bestStreak: 1, averageRate: 100 },
});

const CAT_BADGE_DEFAULTS = {
  id: 'scottish_fold',
  goalType: 'RECORDED_WEEKS',
  targetCount: 4,
  currentCount: 3,
  achievedAt: null,
} as const;

/** GET /v1/cat-badges 배지 하나. 기본은 한 주만 더 있으면 만나는 고양이다 */
export const createCatBadgeDto = defineFixture(catBadgeDtoSchema, CAT_BADGE_DEFAULTS);

export const createCatBadgeListDto = defineFixture(catBadgeListResponseSchema, {
  items: [createCatBadgeDto()],
});

export const createCatBadge = defineFixture(catBadgeSchema, CAT_BADGE_DEFAULTS);
