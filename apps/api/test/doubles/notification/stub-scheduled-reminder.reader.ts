import type { RecipientPage } from "#api/modules/notification/reminders/application/ports/recipient-page.port";
import {
  type CustomTimeReminderParams,
  type DailyReminderParams,
  type FixedTimeReminderParams,
  type PeriodReportParams,
  ScheduledReminderReaderPort,
} from "#api/modules/notification/reminders/application/ports/scheduled-reminder.reader.port";
import type {
  EveningReminderUserReadModel,
  LunchNudgeUserReadModel,
  MorningReminderUserReadModel,
  UserIdReadModel,
} from "#api/modules/notification/reminders/application/read-models/scheduler.read-model";
import { recipientPageOf } from "#test/doubles/notification/recipient-page-of";

export interface ScheduledReminderQuery {
  readonly method: keyof ScheduledReminderReaderPort;
  readonly params: CustomTimeReminderParams | FixedTimeReminderParams | PeriodReportParams;
}

// 조회마다 넣어 둔 대상을 그대로 주고 조회 조건을 남긴다. 유료·무료 구분과 시각 조건은 SQL이 맡는다
export class StubScheduledReminderReader extends ScheduledReminderReaderPort {
  premiumMorningUsers: MorningReminderUserReadModel[] = [];
  freeMorningUsers: MorningReminderUserReadModel[] = [];
  premiumEveningUsers: EveningReminderUserReadModel[] = [];
  freeEveningUsers: EveningReminderUserReadModel[] = [];
  lunchNudgeUsers: LunchNudgeUserReadModel[] = [];
  weeklyReportRecipients: UserIdReadModel[] = [];
  monthlyReportRecipients: UserIdReadModel[] = [];
  readonly queries: ScheduledReminderQuery[] = [];

  async listPremiumMorningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]> {
    this.queries.push({ method: "listPremiumMorningReminderUsers", params });
    return recipientPageOf(this.premiumMorningUsers, page, ({ id }) => id);
  }

  async listFreeMorningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]> {
    this.queries.push({ method: "listFreeMorningReminderUsers", params });
    return recipientPageOf(this.freeMorningUsers, page, ({ id }) => id);
  }

  async listPremiumEveningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]> {
    this.queries.push({ method: "listPremiumEveningReminderUsers", params });
    return recipientPageOf(this.premiumEveningUsers, page, ({ id }) => id);
  }

  async listFreeEveningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]> {
    this.queries.push({ method: "listFreeEveningReminderUsers", params });
    return recipientPageOf(this.freeEveningUsers, page, ({ id }) => id);
  }

  async listLunchNudgeUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<LunchNudgeUserReadModel[]> {
    this.queries.push({ method: "listLunchNudgeUsers", params });
    return recipientPageOf(this.lunchNudgeUsers, page, ({ id }) => id);
  }

  async listWeeklyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]> {
    this.queries.push({ method: "listWeeklyReportRecipients", params });
    return recipientPageOf(this.weeklyReportRecipients, page, ({ id }) => id);
  }

  async listMonthlyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]> {
    this.queries.push({ method: "listMonthlyReportRecipients", params });
    return recipientPageOf(this.monthlyReportRecipients, page, ({ id }) => id);
  }

  queriedMethods(): Array<keyof ScheduledReminderReaderPort> {
    return this.queries.map(({ method }) => method);
  }
}
