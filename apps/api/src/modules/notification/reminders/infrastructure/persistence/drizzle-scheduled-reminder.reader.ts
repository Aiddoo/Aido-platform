import { TransactionHost } from "@nestjs-cls/transactional";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gt, inArray, not, or, sql, type SQL } from "drizzle-orm";

import {
  freeAccessCondition,
  premiumAccessCondition,
} from "#api/modules/access/feature-grants/access-feature-grants-persistence.public";
import {
  userDeliveryPreference,
  userReminderPreference,
} from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import { userRecipients } from "#api/modules/identity/users/identity-users-persistence.public";
import {
  hasCompletedTodoBetween,
  hasTodoBetween,
  openTodoCountEndingOn,
  todoDayAgendaOf,
} from "#api/modules/planning/todos/planning-todos-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import type { RecipientPage } from "#api/shared/application/recipient-page";
import { instantToDate } from "#api/shared/domain/time/instant";

import { notificationRetentionAssignmentsConfig } from "../../../retention-assignments/notification-retention-assignments.config.js";
import type {
  CustomTimeReminderParams,
  DailyReminderParams,
  FixedTimeReminderParams,
  PeriodReportParams,
  ScheduledReminderReaderPort,
} from "../../application/ports/scheduled-reminder.reader.port.js";
import type {
  EveningReminderUserReadModel,
  LunchNudgeUserReadModel,
  MorningReminderUserReadModel,
  UserIdReadModel,
} from "../../application/read-models/scheduler.read-model.js";
import { toTodoDayAgenda } from "./scheduler-row.mapper.js";
import {
  afterRecipient,
  lastUsedWithin,
  recentTreatmentExclusion,
  type SchedulerRetentionSettings,
  userInTimezones,
} from "./scheduler.query-fragment.js";

interface ReminderAudience {
  readonly recipientCondition: SQL | undefined;
  readonly reminderTime: (preference: ReturnType<typeof userReminderPreference>) => SQL | undefined;
}

function agendaColumns(agenda: ReturnType<typeof todoDayAgendaOf>) {
  return {
    totalCount: agenda.totalCount,
    openCount: agenda.openCount,
    nextTimedTitle: agenda.nextTimedTitle,
    nextTimedLocalTime: agenda.nextTimedLocalTime,
    firstOpenTitle: agenda.firstOpenTitle,
  };
}

@Injectable()
export class DrizzleScheduledReminderReader implements ScheduledReminderReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #retention: SchedulerRetentionSettings;
  readonly #clock: ClockPort;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    @Inject(notificationRetentionAssignmentsConfig.KEY) retention: SchedulerRetentionSettings,
    clock: ClockPort,
  ) {
    this.#transactionHost = transactionHost;
    this.#retention = retention;
    this.#clock = clock;
  }

  async listPremiumMorningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]> {
    const { times, userId } = params;
    // 빈 times로 or()를 만들면 조건이 사라져 모든 프리미엄 사용자가 맞는다
    if (times.length === 0) {
      return [];
    }
    const recipients = userRecipients();
    return this.#morningReminderUsers(params, page, {
      recipientCondition: and(
        userId == null ? undefined : eq(recipients.userId, userId.value),
        premiumAccessCondition(recipients.table, this.#now()),
      ),
      reminderTime: (preference) =>
        or(
          ...times.map(({ hour, minute }) =>
            and(
              eq(preference.morningReminderHour, hour),
              eq(preference.morningReminderMinute, minute),
            ),
          ),
        ),
    });
  }

  async listFreeMorningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<MorningReminderUserReadModel[]> {
    return this.#morningReminderUsers(params, page, {
      recipientCondition: freeAccessCondition(userRecipients().table, this.#now()),
      reminderTime: () => undefined,
    });
  }

  async listPremiumEveningReminderUsers(
    params: CustomTimeReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]> {
    const { times, userId } = params;
    // 빈 times로 or()를 만들면 조건이 사라져 모든 프리미엄 사용자가 맞는다
    if (times.length === 0) {
      return [];
    }
    const recipients = userRecipients();
    return this.#eveningReminderUsers(params, page, {
      recipientCondition: and(
        userId == null ? undefined : eq(recipients.userId, userId.value),
        premiumAccessCondition(recipients.table, this.#now()),
      ),
      reminderTime: (preference) =>
        or(
          ...times.map(({ hour, minute }) =>
            and(
              eq(preference.eveningReminderHour, hour),
              eq(preference.eveningReminderMinute, minute),
            ),
          ),
        ),
    });
  }

  async listFreeEveningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
  ): Promise<EveningReminderUserReadModel[]> {
    return this.#eveningReminderUsers(params, page, {
      recipientCondition: freeAccessCondition(userRecipients().table, this.#now()),
      reminderTime: () => undefined,
    });
  }

  listLunchNudgeUsers(
    params: FixedTimeReminderParams,
    page: RecipientPage,
  ): Promise<LunchNudgeUserReadModel[]> {
    const { timezones, today, tomorrow, lastUse } = params;
    const recipients = userRecipients();
    const preference = userDeliveryPreference();
    return this.#db
      .select({
        id: recipients.userId,
        lastActiveAt: recipients.lastActiveAt,
        createdAt: recipients.createdAt,
        timezone: preference.timezone,
      })
      .from(recipients.table)
      .innerJoin(preference, eq(preference.userId, recipients.userId))
      .where(
        and(
          afterRecipient(recipients.userId, page),
          recentTreatmentExclusion(this.#retention, this.#clock, recipients.userId),
          inArray(preference.timezone, [...timezones]),
          lastUsedWithin(recipients, lastUse),
          hasTodoBetween(recipients.userId, today, tomorrow),
          not(hasCompletedTodoBetween(recipients.userId, today, tomorrow)),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
  }

  listWeeklyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]> {
    return this.#findPeriodReportRecipients(params, page);
  }

  listMonthlyReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]> {
    return this.#findPeriodReportRecipients(params, page);
  }

  #findPeriodReportRecipients(
    params: PeriodReportParams,
    page: RecipientPage,
  ): Promise<UserIdReadModel[]> {
    const { timezones, periodStart, periodEnd } = params;
    const recipients = userRecipients();
    return this.#db
      .select({ id: recipients.userId })
      .from(recipients.table)
      .where(
        and(
          afterRecipient(recipients.userId, page),
          userInTimezones(recipients.userId, timezones),
          premiumAccessCondition(recipients.table, this.#now()),
          hasTodoBetween(recipients.userId, periodStart, periodEnd),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
  }

  async #morningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
    { recipientCondition, reminderTime }: ReminderAudience,
  ): Promise<MorningReminderUserReadModel[]> {
    const { timezones, today, localTime, lastUse } = params;
    const recipients = userRecipients();
    const preference = userReminderPreference();
    const agenda = todoDayAgendaOf(
      recipients.userId,
      { date: today, fromLocalTime: localTime },
      "today_agenda",
    );
    const rows = await this.#db
      .select({
        id: recipients.userId,
        lastActiveAt: recipients.lastActiveAt,
        createdAt: recipients.createdAt,
        timezone: preference.timezone,
        locale: preference.locale,
        timeFormat: preference.timeFormat,
        today: agendaColumns(agenda),
        leftoverCount: openTodoCountEndingOn(recipients.userId, today.subtract({ days: 1 })),
      })
      .from(recipients.table)
      .innerJoin(preference, eq(preference.userId, recipients.userId))
      .innerJoinLateral(agenda, sql`true`)
      .where(
        and(
          afterRecipient(recipients.userId, page),
          recipientCondition,
          inArray(preference.timezone, [...timezones]),
          reminderTime(preference),
          lastUsedWithin(recipients, lastUse),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
    return rows.map(({ locale, timeFormat, today: todayRow, ...row }) => ({
      ...row,
      preference: { locale, timeFormat },
      today: toTodoDayAgenda(todayRow),
    }));
  }

  async #eveningReminderUsers(
    params: DailyReminderParams,
    page: RecipientPage,
    { recipientCondition, reminderTime }: ReminderAudience,
  ): Promise<EveningReminderUserReadModel[]> {
    const { timezones, today, tomorrow, localTime, lastUse } = params;
    const recipients = userRecipients();
    const preference = userReminderPreference();
    const todayAgenda = todoDayAgendaOf(
      recipients.userId,
      { date: today, fromLocalTime: localTime },
      "today_agenda",
    );
    const tomorrowAgenda = todoDayAgendaOf(
      recipients.userId,
      { date: tomorrow },
      "tomorrow_agenda",
    );
    const rows = await this.#db
      .select({
        id: recipients.userId,
        lastActiveAt: recipients.lastActiveAt,
        createdAt: recipients.createdAt,
        timezone: preference.timezone,
        locale: preference.locale,
        timeFormat: preference.timeFormat,
        currentStreak: preference.currentStreak,
        lastCompletedDate: preference.lastCompletedDate,
        today: agendaColumns(todayAgenda),
        tomorrow: agendaColumns(tomorrowAgenda),
      })
      .from(recipients.table)
      .innerJoin(preference, eq(preference.userId, recipients.userId))
      .innerJoinLateral(todayAgenda, sql`true`)
      .innerJoinLateral(tomorrowAgenda, sql`true`)
      .where(
        and(
          afterRecipient(recipients.userId, page),
          recipientCondition,
          inArray(preference.timezone, [...timezones]),
          reminderTime(preference),
          lastUsedWithin(recipients, lastUse),
          gt(todayAgenda.totalCount, 0),
        ),
      )
      .orderBy(asc(recipients.userId))
      .limit(page.limit);
    return rows.map(
      ({
        locale,
        timeFormat,
        currentStreak,
        lastCompletedDate,
        today: todayRow,
        tomorrow: tomorrowRow,
        ...row
      }) => ({
        ...row,
        preference: { locale, timeFormat, currentStreak, lastCompletedDate },
        today: toTodoDayAgenda(todayRow),
        tomorrow: toTodoDayAgenda(tomorrowRow),
      }),
    );
  }

  #now(): Date {
    return instantToDate(this.#clock.now());
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
