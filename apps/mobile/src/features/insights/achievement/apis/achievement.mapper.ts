import type { CatBadgeListResponse } from '@aido/api/contracts/cat-badge/v1';
import type {
  WeeklyAchievementDto,
  WeeklyAchievementListResponse,
  WeeklyAchievementYearsResponse,
} from '@aido/api/contracts/weekly-achievement/v1';
import { CAT_BADGE_UNKNOWN } from '@aido/api/vocabulary';
import { dateKeySchema } from '@src/shared/date/date-key';
import { toInstant, toNullableInstant } from '@src/shared/date/instant';
import { pick } from 'es-toolkit';

import type { AchievementYears } from '../domains/achievement-years.model';
import type { CatBadge } from '../domains/cat-badge.model';
import type { WeeklyAchievementPage } from '../domains/weekly-achievement-page.model';
import type { WeeklyAchievement } from '../domains/weekly-achievement.model';

export function toWeeklyAchievement(dto: WeeklyAchievementDto): WeeklyAchievement {
  return {
    ...pick(dto, ['id', 'year', 'week', 'totalTodos', 'completedTodos', 'completionRate']),
    dateRange: {
      startDate: dateKeySchema.parse(dto.dateRange.startDate),
      endDate: dateKeySchema.parse(dto.dateRange.endDate),
    },
    achievedAt: toInstant(dto.achievedAt),
  };
}

export function toWeeklyAchievementPage(dto: WeeklyAchievementListResponse): WeeklyAchievementPage {
  return {
    items: dto.items.map(toWeeklyAchievement),
    nextCursor: dto.pagination.hasNext ? dto.pagination.nextCursor : null,
    summary: pick(dto.summary, [
      'totalWeeks',
      'perfectWeeks',
      'currentStreak',
      'bestStreak',
      'averageRate',
    ]),
  };
}

export function toAchievementYears(dto: WeeklyAchievementYearsResponse): AchievementYears {
  return { years: dto.years };
}

/** 이 버전이 모르는 고양이나 기준은 그 배지만 빼고 나머지는 그대로 보인다 */
export function toCatBadges(dto: CatBadgeListResponse): CatBadge[] {
  return dto.items.flatMap((item) => {
    const { id, goalType } = item;
    if (id === CAT_BADGE_UNKNOWN || goalType === CAT_BADGE_UNKNOWN) {
      return [];
    }
    return [
      {
        ...pick(item, ['targetCount', 'currentCount']),
        id,
        goalType,
        achievedAt: toNullableInstant(item.achievedAt),
      },
    ];
  });
}
