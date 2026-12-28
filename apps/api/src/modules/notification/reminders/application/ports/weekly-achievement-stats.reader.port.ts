import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  UserTodoCountReadModel,
  WeeklyAchievementRecipientReadModel,
} from "../read-models/scheduler.read-model.js";

/** [periodStart, periodEnd) 로컬 날짜 범위 */
export interface WeeklyStatsParams {
  readonly timezones: readonly string[];
  readonly periodStart: Temporal.PlainDate;
  readonly periodEnd: Temporal.PlainDate;
}

// 여러 날 할 일은 기간 안의 날마다 하나로 센다(planning 날짜 겹침 규칙과 같다)
export abstract class WeeklyAchievementStatsReaderPort {
  abstract groupTotalTodosByUser(
    params: WeeklyStatsParams,
    page: RecipientPage,
  ): Promise<UserTodoCountReadModel[]>;
  /** userIds 중 기간에 끝낸 할 일이 있는 사용자 */
  abstract groupCompletedTodosByUser(
    params: WeeklyStatsParams,
    userIds: readonly UserId[],
  ): Promise<UserTodoCountReadModel[]>;
  /** 주간 달성 푸시 대상인 무료(비구독·비관리자) 사용자 */
  abstract listFreeRecipients(
    userIds: readonly UserId[],
  ): Promise<WeeklyAchievementRecipientReadModel[]>;
}
