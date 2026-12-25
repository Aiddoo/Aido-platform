import {
  weeklyAchievementDetailResponseSchema,
  weeklyAchievementListResponseSchema,
} from '@aido/api/contracts/weekly-achievement/v1';

import { weeklyAchievementPageSchema } from '../domains/weekly-achievement-page.model';
import { toWeeklyAchievementPage } from './achievement.mapper';

const dto = weeklyAchievementDetailResponseSchema.parse({
  id: 42,
  year: 2026,
  week: 10,
  weekLabel: '3월 2주차',
  dateRange: { startDate: '2026-03-02', endDate: '2026-03-08' },
  totalTodos: 15,
  completedTodos: 14,
  completionRate: 93.3,
  achievedAt: '2026-03-08T14:30:00.000Z',
});

describe('toWeeklyAchievementPage', () => {
  it('목록 응답의 페이지 정보와 요약을 앱의 페이지 모델로 바꾼다', () => {
    // Given
    const listDto = weeklyAchievementListResponseSchema.parse({
      items: [dto],
      pagination: { nextCursor: 21, hasNext: true, size: 20 },
      summary: {
        totalWeeks: 8,
        perfectWeeks: 3,
        currentStreak: 4,
        bestStreak: 6,
        averageRate: 87,
      },
    });

    // When
    const page = toWeeklyAchievementPage(listDto);

    // Then
    expect(weeklyAchievementPageSchema.parse(page)).toEqual(page);
    expect(page).toMatchObject({ nextCursor: 21, summary: { perfectWeeks: 3 } });
    expect(page.items).toHaveLength(1);
  });
});
