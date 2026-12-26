import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { ReminderTime } from "../../domain/local-clock.domain-service.js";
import type {
  EveningReminderUserReadModel,
  ReminderCountUserReadModel,
  UserIdReadModel,
} from "../read-models/scheduler.read-model.js";
import type { RecipientPage } from "./recipient-page.port.js";

export interface CustomTimeReminderParams {
  /** 이 분에 현지 날짜·시·분이 같은 시간대들 */
  readonly timezones: readonly string[];
  /** 이 분에 울릴 시:분들(봄 DST 틈 뒤 첫 분이면 틈 안의 시각도 함께다) */
  readonly times: readonly ReminderTime[];
  readonly today: Temporal.PlainDate;
  readonly tomorrow: Temporal.PlainDate;
  /** 리마인더 시간을 바꾼 직후 그 사용자만 볼 때 */
  readonly userId?: UserId;
}

export interface FixedTimeReminderParams {
  readonly timezones: readonly string[];
  readonly today: Temporal.PlainDate;
  readonly tomorrow: Temporal.PlainDate;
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
  ): Promise<ReminderCountUserReadModel[]>;
  abstract listFreeMorningReminderUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<ReminderCountUserReadModel[]>;
  /** 오늘 할 일이 있는 사용자만 */
  abstract listPremiumEveningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]>;
  /** 오늘 할 일이 있는 사용자만 */
  abstract listFreeEveningReminderUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]>;
  /** 오늘 할 일이 있지만 하나도 끝내지 않은 사용자 */
  abstract listLunchNudgeUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]>;
  abstract listWeeklyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]>;
  abstract listMonthlyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]>;
}
