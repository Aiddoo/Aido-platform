import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn, resolveDateBoundaryTimezone } from "#api/shared/domain/time/timezone-name";

import { computeCatBadgeProgress } from "../../domain/cat-badge-progress.domain-service.js";
import { CAT_BADGE_GOALS } from "../../domain/weekly-achievements.constants.js";
import type { AchievementOwnerTimezoneReaderPort } from "../ports/achievement-owner-timezone.reader.port.js";
import type { WeeklyAchievementRepositoryPort } from "../ports/weekly-achievement.repository.port.js";
import type { CatBadgeReadModel } from "../read-models/cat-badge.read-model.js";

export interface ListCatBadgesQuery {
  readonly userId: string;
}

export interface ListCatBadgesDependencies {
  readonly weeklyAchievementRepository: Pick<WeeklyAchievementRepositoryPort, "listThroughYear">;
  readonly ownerTimezoneReader: Pick<AchievementOwnerTimezoneReaderPort, "read">;
  readonly clock: ClockPort;
}

export class ListCatBadgesUseCase {
  readonly #dependencies: ListCatBadgesDependencies;

  constructor(dependencies: ListCatBadgesDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: ListCatBadgesQuery): Promise<CatBadgeReadModel[]> {
    const { weeklyAchievementRepository, ownerTimezoneReader, clock } = this.#dependencies;
    const userId = UserId.reconstitute(query.userId);
    const timezone = resolveDateBoundaryTimezone(await ownerTimezoneReader.read(userId));
    // 끝난 주의 ISO 연도는 사용자의 올해를 넘지 않아 올해까지 읽으면 기록 전부다
    const { year } = localDateIn(clock.now(), timezone);
    const achievements = await weeklyAchievementRepository.listThroughYear({ userId, year });

    return computeCatBadgeProgress({ goals: CAT_BADGE_GOALS, achievements }).map(
      ({ achievedWeek, ...progress }) => ({
        ...progress,
        achievedAt: achievedWeek?.closedAtIn(timezone) ?? null,
      }),
    );
  }
}
