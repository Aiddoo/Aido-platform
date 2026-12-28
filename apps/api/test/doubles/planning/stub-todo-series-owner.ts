import { TodoSeriesOwnerPort } from "#api/modules/planning/todo-series/application/ports/todo-series-owner.port";
import type { SeriesOwnerActivity } from "#api/modules/planning/todo-series/domain/series-dormancy.domain-service";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class StubTodoSeriesOwner extends TodoSeriesOwnerPort {
  /** 비워 두면 소유자가 방금 활동한 것으로 읽는다. */
  activity: SeriesOwnerActivity | null = null;
  readonly exemptUserIds = new Set<string>();
  /** 정지·탈퇴 대기 계정 */
  readonly suspendedUserIds = new Set<string>();
  readonly exemptionChecks: string[][] = [];
  async listOperatingOwners(
    userIds: readonly UserId[],
  ): Promise<ReadonlyMap<string, SeriesOwnerActivity>> {
    return new Map(
      userIds
        .map((userId) => userId.value)
        .filter((userId) => !this.suspendedUserIds.has(userId))
        .map((userId) => [
          userId,
          this.activity ?? {
            lastActiveAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
            signedUpAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
            timezone: "UTC",
          },
        ]),
    );
  }
  async listDormancyExemptUserIds(userIds: readonly UserId[]): Promise<ReadonlySet<string>> {
    const ids = userIds.map((userId) => userId.value);
    this.exemptionChecks.push(ids);
    return new Set(ids.filter((id) => this.exemptUserIds.has(id)));
  }
}
