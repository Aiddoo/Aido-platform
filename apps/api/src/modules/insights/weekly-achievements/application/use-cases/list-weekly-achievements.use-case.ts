import { clampPageSize, toCursorPage } from "#api/shared/application/cursor-page";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import type { WeeklyAchievement } from "../../domain/weekly-achievement.aggregate.js";
import { summarizeWeeklyAchievements } from "../../domain/weekly-achievement.domain-service.js";
import type { AchievementOwnerTimezoneReaderPort } from "../ports/achievement-owner-timezone.reader.port.js";
import type { WeeklyAchievementRepositoryPort } from "../ports/weekly-achievement.repository.port.js";
import type { WeeklyAchievementListReadModel } from "../read-models/weekly-achievement-list.read-model.js";

export interface ListWeeklyAchievementsQuery {
  readonly userId: string;
  readonly year: number;
  readonly cursor?: number;
  readonly size?: number;
}

export interface ListWeeklyAchievementsDependencies {
  readonly weeklyAchievementRepository: Pick<WeeklyAchievementRepositoryPort, "listThroughYear">;
  readonly ownerTimezoneReader: Pick<AchievementOwnerTimezoneReaderPort, "read">;
  readonly clock: ClockPort;
}

function weeksAfterCursor(
  achievements: readonly WeeklyAchievement[],
  { year, cursor }: ListWeeklyAchievementsQuery,
): WeeklyAchievement[] {
  const weeks = achievements.filter(({ isoWeek }) => isoWeek.year === year).toReversed();
  if (cursor == null) {
    return weeks;
  }
  const anchor = weeks.findIndex(({ isoWeek }) => isoWeek.week === cursor);
  return anchor < 0 ? [] : weeks.slice(anchor + 1);
}

export class ListWeeklyAchievementsUseCase {
  readonly #dependencies: ListWeeklyAchievementsDependencies;

  constructor(dependencies: ListWeeklyAchievementsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: ListWeeklyAchievementsQuery): Promise<WeeklyAchievementListReadModel> {
    const { weeklyAchievementRepository, ownerTimezoneReader, clock } = this.#dependencies;
    const userId = UserId.reconstitute(query.userId);
    const size = clampPageSize(query.size);

    const [achievements, timezone] = await Promise.all([
      weeklyAchievementRepository.listThroughYear({ userId, year: query.year }),
      ownerTimezoneReader.read(userId),
    ]);

    const rows = weeksAfterCursor(achievements, query);
    return {
      page: toCursorPage({ rows, size, toCursor: (achievement) => achievement.isoWeek.week }),
      summary: summarizeWeeklyAchievements({ year: query.year, achievements }),
      localToday: localDateIn(clock.now(), timezone),
    };
  }
}
