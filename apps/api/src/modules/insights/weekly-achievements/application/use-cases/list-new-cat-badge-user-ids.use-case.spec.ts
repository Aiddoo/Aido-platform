import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryWeeklyAchievementRepository } from "#test/doubles/insights/in-memory-weekly-achievement.repository";
import {
  createWeeklyAchievementFixture,
  WEEKLY_ACHIEVEMENT_FIXTURE_OTHER_USER_ID,
  WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID,
} from "#test/fixtures/insights/weekly-achievement.fixture";

import { ListNewCatBadgeUserIdsUseCase } from "./list-new-cat-badge-user-ids.use-case.js";

const USER = UserId.reconstitute(WEEKLY_ACHIEVEMENT_FIXTURE_USER_ID);
const OTHER = UserId.reconstitute(WEEKLY_ACHIEVEMENT_FIXTURE_OTHER_USER_ID);

describe("ListNewCatBadgeUserIdsUseCase", () => {
  it("사용자마다 자기 기록만으로 세어 그 주에 고양이를 처음 만난 사람만 준다", async () => {
    // Given
    // USER는 10주가 첫 기록이고, OTHER는 9주에 첫 고양이를 이미 만났다
    const useCase = new ListNewCatBadgeUserIdsUseCase({
      weeklyAchievementRepository: new InMemoryWeeklyAchievementRepository([
        createWeeklyAchievementFixture({ id: 1, userId: USER.value, week: 10 }),
        createWeeklyAchievementFixture({ id: 2, userId: OTHER.value, week: 9 }),
        createWeeklyAchievementFixture({ id: 3, userId: OTHER.value, week: 10 }),
      ]),
    });

    // When
    const userIds = await useCase.execute({ userIds: [USER, OTHER], year: 2026, week: 10 });

    // Then
    expect([...userIds]).toEqual([USER.value]);
  });

  it("묻지 않은 사용자는 새로 만났어도 주지 않는다", async () => {
    // Given
    const useCase = new ListNewCatBadgeUserIdsUseCase({
      weeklyAchievementRepository: new InMemoryWeeklyAchievementRepository([
        createWeeklyAchievementFixture({ userId: OTHER.value, week: 10 }),
      ]),
    });

    // When
    const userIds = await useCase.execute({ userIds: [USER], year: 2026, week: 10 });

    // Then
    expect([...userIds]).toEqual([]);
  });
});
