import { sortBy } from "es-toolkit";

import { WeeklyAchievementRepositoryPort } from "#api/modules/insights/weekly-achievements/application/ports/weekly-achievement.repository.port";
import type { IsoWeek } from "#api/modules/insights/weekly-achievements/domain/iso-week.vo";
import { WeeklyAchievementId } from "#api/modules/insights/weekly-achievements/domain/weekly-achievement-id.vo";
import { WeeklyAchievement } from "#api/modules/insights/weekly-achievements/domain/weekly-achievement.aggregate";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

function weekKey(userId: UserId, isoWeek: IsoWeek): string {
  return `${userId.value}:${isoWeek.year}:${isoWeek.week}`;
}

function copyOf(achievement: WeeklyAchievement): WeeklyAchievement {
  return WeeklyAchievement.reconstitute(achievement.toPrimitives());
}

// Drizzle 저장소처럼 사용자·주가 같으면 처음 id를 두고 할 일 수·달성 시각만 덮어쓴다
export class InMemoryWeeklyAchievementRepository extends WeeklyAchievementRepositoryPort {
  readonly #achievements = new Map<string, WeeklyAchievement>();
  #sequence: number;

  constructor(achievements: readonly WeeklyAchievement[] = []) {
    super();
    for (const achievement of achievements) {
      this.#achievements.set(weekKey(achievement.userId, achievement.isoWeek), copyOf(achievement));
    }
    this.#sequence = Math.max(0, ...achievements.map((achievement) => achievement.id.value));
  }

  get size(): number {
    return this.#achievements.size;
  }

  async nextIds(count: number): Promise<WeeklyAchievementId[]> {
    return Array.from({ length: count }, () => {
      this.#sequence += 1;
      return WeeklyAchievementId.reconstitute(this.#sequence);
    });
  }

  async listThroughYear(params: {
    readonly userId: UserId;
    readonly year: number;
  }): Promise<WeeklyAchievement[]> {
    const throughYear = this.#owned(params.userId).filter(
      (achievement) => achievement.isoWeek.year <= params.year,
    );
    return sortBy(throughYear, [
      (achievement) => achievement.isoWeek.year,
      (achievement) => achievement.isoWeek.week,
    ]).map(copyOf);
  }

  async listByUsers(userIds: readonly UserId[]): Promise<WeeklyAchievement[]> {
    const owners = new Set(userIds.map((userId) => userId.value));
    return [...this.#achievements.values()]
      .filter((achievement) => owners.has(achievement.userId.value))
      .map(copyOf);
  }

  async listRecordedYears(userId: UserId): Promise<number[]> {
    const years = new Set(this.#owned(userId).map((achievement) => achievement.isoWeek.year));
    return [...years].toSorted((left, right) => right - left);
  }

  async findByWeek(params: {
    readonly userId: UserId;
    readonly isoWeek: IsoWeek;
  }): Promise<WeeklyAchievement | null> {
    const found = this.#achievements.get(weekKey(params.userId, params.isoWeek));
    return found == null ? null : copyOf(found);
  }

  async saveAll(achievements: readonly WeeklyAchievement[]): Promise<void> {
    const latestByWeek = new Map(
      achievements.map((achievement) => [
        weekKey(achievement.userId, achievement.isoWeek),
        achievement,
      ]),
    );
    for (const [key, achievement] of latestByWeek) {
      const existing = this.#achievements.get(key);
      this.#achievements.set(
        key,
        existing == null
          ? copyOf(achievement)
          : WeeklyAchievement.reconstitute({
              ...achievement.toPrimitives(),
              id: existing.id.value,
            }),
      );
    }
  }

  #owned(userId: UserId): WeeklyAchievement[] {
    return [...this.#achievements.values()].filter((achievement) =>
      achievement.userId.equals(userId),
    );
  }
}
