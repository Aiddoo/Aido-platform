import { groupBy } from "es-toolkit";

import { hasNewCatBadge } from "../../domain/cat-badge-progress.domain-service.js";
import { IsoWeek } from "../../domain/iso-week.vo.js";
import { CAT_BADGE_GOALS } from "../../domain/weekly-achievements.constants.js";
import type { NewCatBadgeCriteria } from "../ports/new-cat-badge.reader.port.js";
import type { WeeklyAchievementRepositoryPort } from "../ports/weekly-achievement.repository.port.js";

export interface ListNewCatBadgeUserIdsDependencies {
  readonly weeklyAchievementRepository: Pick<WeeklyAchievementRepositoryPort, "listByUsers">;
}

export class ListNewCatBadgeUserIdsUseCase {
  readonly #dependencies: ListNewCatBadgeUserIdsDependencies;

  constructor(dependencies: ListNewCatBadgeUserIdsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: NewCatBadgeCriteria): Promise<ReadonlySet<string>> {
    const isoWeek = IsoWeek.create(query.year, query.week);
    // 배지는 저장하지 않아 처음 채운 주를 알려면 앞선 기록까지 모두 있어야 한다
    const achievements = await this.#dependencies.weeklyAchievementRepository.listByUsers(
      query.userIds,
    );
    const achievementsByUserId = groupBy(achievements, ({ userId }) => userId.value);
    return new Set(
      Object.entries(achievementsByUserId).flatMap(([userId, owned]) =>
        hasNewCatBadge({ goals: CAT_BADGE_GOALS, achievements: owned, isoWeek }) ? [userId] : [],
      ),
    );
  }
}
