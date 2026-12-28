import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { ReminderTime } from "../../domain/local-clock.domain-service.js";
import type { LastUseRange } from "../../domain/recipient-activity.domain-service.js";
import type {
  EveningReminderUserReadModel,
  LunchNudgeUserReadModel,
  MorningReminderUserReadModel,
  UserIdReadModel,
} from "../read-models/scheduler.read-model.js";

export interface FixedTimeReminderParams {
  /** 이 분에 현지 날짜·시·분이 같은 시간대들 */
  readonly timezones: readonly string[];
  readonly today: Temporal.PlainDate;
  readonly tomorrow: Temporal.PlainDate;
  /** 마지막 활동(앱을 연 적이 없으면 가입)이 이 범위인 사람만 읽는다 */
  readonly lastUse: LastUseRange;
}

export interface DailyReminderParams extends FixedTimeReminderParams {
  /** 이 분의 현지 시각 HH:mm. 이보다 이른 오늘 할 일은 첫 일정으로 고르지 않는다 */
  readonly localTime: string;
}

export interface CustomTimeReminderParams extends DailyReminderParams {
  /** 이 분에 울릴 시:분들(봄 DST 틈 뒤 첫 분이면 틈 안의 시각도 함께다) */
  readonly times: readonly ReminderTime[];
  /** 리마인더 시간을 바꾼 직후 그 사용자만 볼 때 */
  readonly userId?: UserId;
}

export interface PeriodReportParams {
  readonly timezones: readonly string[];
  readonly periodStart: Temporal.PlainDate;
  readonly periodEnd: Temporal.PlainDate;
}

// 유료는 고른 시각, 무료는 고정 시각 쿼리를 따로 두어 전략이 "무료 조회 생략"을 정한다
export abstract class ScheduledReminderReaderPort {
  abstract listPremiumMorningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]>;
  abstract listFreeMorningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]>;
  /** 오늘 할 일이 있는 사용자만 */
  abstract listPremiumEveningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]>;
  /** 오늘 할 일이 있는 사용자만 */
  abstract listFreeEveningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]>;
  /** 오늘 할 일이 있지만 하나도 끝내지 않은 사용자 */
  abstract listLunchNudgeUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<LunchNudgeUserReadModel[]>;
  abstract listWeeklyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]>;
  abstract listMonthlyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]>;
}
