import {
  type NewCatBadgeCriteria,
  NewCatBadgeReaderPort,
} from "#api/modules/insights/weekly-achievements/application/ports/new-cat-badge.reader.port";

interface AchievedWeek {
  readonly year: number;
  readonly week: number;
}

// 사용자마다 고양이를 처음 만난 주를 정해 두고, 물어본 주와 같은 사용자만 준다
export class StubNewCatBadgeReader extends NewCatBadgeReaderPort {
  readonly #achievedWeeks = new Map<string, AchievedWeek>();

  givenNewCatBadge(userId: string, achievedWeek: AchievedWeek): void {
    this.#achievedWeeks.set(userId, achievedWeek);
  }

  async listUserIdsWithNewCatBadge(criteria: NewCatBadgeCriteria): Promise<ReadonlySet<string>> {
    return new Set(
      criteria.userIds
        .map(({ value }) => value)
        .filter((userId) => {
          const achievedWeek = this.#achievedWeeks.get(userId);
          return achievedWeek?.year === criteria.year && achievedWeek.week === criteria.week;
        }),
    );
  }
}
