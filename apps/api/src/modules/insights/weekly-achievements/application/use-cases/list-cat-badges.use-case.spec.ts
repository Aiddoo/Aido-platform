import { InMemoryWeeklyAchievementRepository } from "#test/doubles/insights/in-memory-weekly-achievement.repository";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import {
  createWeeklyAchievementFixture,
  WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID,
} from "#test/fixtures/insights/weekly-achievement.fixture";

import type { WeeklyAchievement } from "../../domain/weekly-achievement.aggregate.js";
import { CAT_BADGE_GOALS } from "../../domain/weekly-achievements.constants.js";
import { ListCatBadgesUseCase } from "./list-cat-badges.use-case.js";

function useCaseWith({
  achievements,
  timezone = "Asia/Seoul",
  now = "2026-03-09T03:00:00Z",
}: {
  achievements: readonly WeeklyAchievement[];
  timezone?: string;
  now?: string;
}) {
  return new ListCatBadgesUseCase({
    weeklyAchievementRepository: new InMemoryWeeklyAchievementRepository(achievements),
    ownerTimezoneReader: { read: async () => timezone },
    clock: new FixedClock(Temporal.Instant.from(now)),
  });
}

describe("ListCatBadgesUseCase", () => {
  it("기록이 없어도 고양이를 정한 차례로 모두 주고 만난 고양이는 없다", async () => {
    // Given
    const useCase = useCaseWith({ achievements: [] });

    // When
    const catBadges = await useCase.execute({ userId: WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID });

    // Then
    expect(catBadges.map(({ id }) => id)).toEqual(CAT_BADGE_GOALS.map(({ id }) => id));
    expect(
      catBadges.filter(({ currentCount, achievedAt }) => currentCount !== 0 || achievedAt != null),
    ).toEqual([]);
  });

  it.each([
    // 2026년 10주는 3월 8일 일요일에 끝난다. 로스앤젤레스는 그날 서머타임이 시작한다
    { timezone: "Asia/Seoul", achievedAt: "2026-03-08T15:00:00Z" },
    { timezone: "America/Los_Angeles", achievedAt: "2026-03-09T07:00:00Z" },
    { timezone: "읽을 수 없는 시간대", achievedAt: "2026-03-09T00:00:00Z" },
  ])("$timezone 사용자는 목표를 채운 주가 끝난 순간에 만난다", async ({ timezone, achievedAt }) => {
    // Given
    const useCase = useCaseWith({
      achievements: [createWeeklyAchievementFixture({ year: 2026, week: 10 })],
      timezone,
    });

    // When
    const [firstCatBadge] = await useCase.execute({ userId: WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID });

    // Then
    expect(firstCatBadge?.id).toBe("default");
    expect(firstCatBadge?.achievedAt?.toString()).toBe(achievedAt);
  });

  it("해가 바뀐 뒤에도 지난해 기록부터 센다", async () => {
    // Given
    const useCase = useCaseWith({
      achievements: [
        createWeeklyAchievementFixture({ id: 1, year: 2025, week: 52 }),
        createWeeklyAchievementFixture({ id: 2, year: 2026, week: 53 }),
        createWeeklyAchievementFixture({ id: 3, year: 2027, week: 1 }),
      ],
      now: "2027-01-11T03:00:00Z",
    });

    // When
    const [firstCatBadge] = await useCase.execute({ userId: WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID });

    // Then
    expect(firstCatBadge?.currentCount).toBe(3);
  });
});
