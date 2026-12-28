import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { weeklyAchievement as weeklyAchievementTable } from "#api/platform/database/schema/insights.schema";
import { nextSequenceValues } from "#api/platform/database/sequence";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { WeeklyAchievementRepositoryPort } from "../../application/ports/weekly-achievement.repository.port.js";
import type { IsoWeek } from "../../domain/iso-week.vo.js";
import { WeeklyAchievementId } from "../../domain/weekly-achievement-id.vo.js";
import type { WeeklyAchievement } from "../../domain/weekly-achievement.aggregate.js";
import { toWeeklyAchievement, toWeeklyAchievementRow } from "./weekly-achievement-row.mapper.js";

const ROW_COLUMNS = {
  id: true,
  userId: true,
  year: true,
  week: true,
  totalTodos: true,
  completedTodos: true,
  achievedAt: true,
} as const;

const excluded = alias(weeklyAchievementTable, "excluded");

@Injectable()
export class DrizzleWeeklyAchievementRepository implements WeeklyAchievementRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async nextIds(count: number): Promise<WeeklyAchievementId[]> {
    const values = await nextSequenceValues(this.#db, weeklyAchievementTable.id, count);
    return values.map((value) => WeeklyAchievementId.reconstitute(value));
  }

  async listThroughYear(params: {
    readonly userId: UserId;
    readonly year: number;
  }): Promise<WeeklyAchievement[]> {
    const rows = await this.#db.query.weeklyAchievement.findMany({
      columns: ROW_COLUMNS,
      where: { userId: params.userId.value, year: { lte: params.year } },
      orderBy: { year: "asc", week: "asc" },
    });
    return rows.map(toWeeklyAchievement);
  }

  async listByUsers(userIds: readonly UserId[]): Promise<WeeklyAchievement[]> {
    if (userIds.length === 0) {
      return [];
    }
    const rows = await this.#db.query.weeklyAchievement.findMany({
      columns: ROW_COLUMNS,
      where: { userId: { in: userIds.map((userId) => userId.value) } },
    });
    return rows.map(toWeeklyAchievement);
  }

  async listRecordedYears(userId: UserId): Promise<number[]> {
    const rows = await this.#db
      .selectDistinct({ year: weeklyAchievementTable.year })
      .from(weeklyAchievementTable)
      .where(eq(weeklyAchievementTable.userId, userId.value))
      .orderBy(desc(weeklyAchievementTable.year));
    return rows.map((row) => row.year);
  }

  async findByWeek(params: {
    readonly userId: UserId;
    readonly isoWeek: IsoWeek;
  }): Promise<WeeklyAchievement | null> {
    const row = await this.#db.query.weeklyAchievement.findFirst({
      columns: ROW_COLUMNS,
      where: {
        userId: params.userId.value,
        year: params.isoWeek.year,
        week: params.isoWeek.week,
      },
    });
    return row == null ? null : toWeeklyAchievement(row);
  }

  async saveAll(achievements: readonly WeeklyAchievement[]): Promise<void> {
    if (achievements.length === 0) {
      return;
    }

    // 한 문장에 같은 키가 둘이면 ON CONFLICT DO UPDATE가 실패하므로 마지막 값만 남긴다
    const latestByWeek = new Map(
      achievements.map((achievement) => [
        `${achievement.userId.value}:${achievement.isoWeek.year}:${achievement.isoWeek.week}`,
        toWeeklyAchievementRow(achievement),
      ]),
    );

    await this.#db
      .insert(weeklyAchievementTable)
      .values([...latestByWeek.values()])
      .onConflictDoUpdate({
        target: [
          weeklyAchievementTable.userId,
          weeklyAchievementTable.year,
          weeklyAchievementTable.week,
        ],
        set: {
          totalTodos: excluded.totalTodos,
          completedTodos: excluded.completedTodos,
          achievedAt: excluded.achievedAt,
        },
      });
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
