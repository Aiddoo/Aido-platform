import type { NewCatBadgeReaderPort } from "#api/modules/insights/weekly-achievements/insights-weekly-achievements-queries.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import { createWeeklyAchievementNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { supportsCatBadges } from "../../../shared/domain/notification-client-capability.domain-service.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { previousIsoWeekOf } from "../../domain/reminder-day.domain-service.js";
import { type SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type {
  WeeklyAchievementStatsReaderPort,
  WeeklyStatsParams,
} from "../ports/weekly-achievement-stats.reader.port.js";
import type { WeeklyAchievementWriterPort } from "../ports/weekly-achievement-writer.port.js";
import type {
  UserTodoCountReadModel,
  WeeklyAchievementRecipientReadModel,
} from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface AchievementWeek {
  readonly isoYear: number;
  readonly isoWeek: number;
}

interface WeeklyAchievementTally {
  readonly userId: string;
  readonly totalTodos: number;
  readonly completedTodos: number;
}

interface WeeklyAchievementStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    WeeklyAchievementStatsReaderPort,
    "listFreeRecipients" | "groupCompletedTodosByUser" | "groupTotalTodosByUser"
  >;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly weeklyAchievementWriter: Pick<WeeklyAchievementWriterPort, "execute">;
  readonly newCatBadgeReader: Pick<NewCatBadgeReaderPort, "listUserIdsWithNewCatBadge">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendWeeklyAchievementUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: WeeklyAchievementStrategyDependencies;

  constructor(dependencies: WeeklyAchievementStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today } = timezoneContext;

    // 월요일 실행 → 이전 주(월~일) 집계
    const week = previousIsoWeekOf(today);
    const params = { timezones, periodStart: week.start, periodEnd: week.end };

    let recordCount = 0;
    let sent = 0;
    // A. DB 집계 (모든 유저, pushEnabled 무관)
    for await (const totals of readRecipientPages(
      (page) => this.#dependencies.reader.groupTotalTodosByUser(params, page),
      ({ userId }) => userId,
    )) {
      const records = await this.#recordWeeklyAchievements(totals, { params, week, today });
      recordCount += records.length;
      sent += await this.#sendPage(records, { week, today });
    }
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.WEEKLY_ACHIEVEMENT_SENT,
        timezones,
        recordCount,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    records: readonly WeeklyAchievementTally[],
    { week, today }: { readonly week: AchievementWeek; readonly today: Temporal.PlainDate },
  ): Promise<number> {
    // C. 알림 발송 (completed > 0 + dedup)
    const completedUserIds = records.filter((r) => r.completedTodos > 0).map((r) => r.userId);

    if (completedUserIds.length === 0) {
      return 0;
    }
    const freeRecipients = await this.#dependencies.reader.listFreeRecipients(
      completedUserIds.map((userId) => UserId.reconstitute(userId)),
    );
    if (freeRecipients.length === 0) {
      return 0;
    }

    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: freeRecipients.map(({ userId }) => UserId.reconstitute(userId)),
        type: "WEEKLY_ACHIEVEMENT",
        notificationDate: today,
      });

    const recipients = freeRecipients.filter(({ userId }) => !alreadyNotified.has(userId));
    const recipientIds = new Set(recipients.map(({ userId }) => userId));
    const finalRecords = records.filter(({ userId }) => recipientIds.has(userId));

    if (finalRecords.length === 0) {
      return 0;
    }

    const [localeOf, newCatBadgeUserIds] = await Promise.all([
      this.#dependencies.preferenceReader.getUserLocales(
        finalRecords.map((r) => UserId.reconstitute(r.userId)),
      ),
      this.#listNewCatBadgeUserIds(recipients, week),
    ]);
    const notifications = finalRecords.map((r) => {
      const message = createWeeklyAchievementNotificationMessage({
        translator: this.#dependencies.translator,
        completedCount: r.completedTodos,
        totalCount: r.totalTodos,
        hasNewCatBadge: newCatBadgeUserIds.has(r.userId),
        locale: localeOf(r.userId),
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.WEEKLY_ACHIEVEMENT,
          recipientId: r.userId,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: r.userId,
        type: "WEEKLY_ACHIEVEMENT" as const,
        purpose: "SCHEDULED_SERVICE" as const,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.WEEKLY_ACHIEVEMENT,
        variantId: message.variantId,
        title: message.title,
        body: message.body,
        copyKey: message.copyKey,
        copyFacts: message.copyFacts,
        notificationDate: today,
      };
    });

    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }

  // 배지 화면이 없는 앱에는 배지를 말하지 않으므로 그 사람의 기록은 읽지 않는다
  async #listNewCatBadgeUserIds(
    recipients: readonly WeeklyAchievementRecipientReadModel[],
    { isoYear, isoWeek }: AchievementWeek,
  ): Promise<ReadonlySet<string>> {
    const userIds = recipients
      .filter(({ lastSeenAppVersion }) => supportsCatBadges(lastSeenAppVersion))
      .map(({ userId }) => UserId.reconstitute(userId));
    if (userIds.length === 0) {
      return new Set();
    }
    return this.#dependencies.newCatBadgeReader.listUserIdsWithNewCatBadge({
      userIds,
      year: isoYear,
      week: isoWeek,
    });
  }

  async #recordWeeklyAchievements(
    totals: readonly UserTodoCountReadModel[],
    {
      params,
      week,
      today,
    }: {
      readonly params: WeeklyStatsParams;
      readonly week: AchievementWeek;
      readonly today: Temporal.PlainDate;
    },
  ): Promise<WeeklyAchievementTally[]> {
    const completedByUser = await this.#dependencies.reader.groupCompletedTodosByUser(
      params,
      totals.map(({ userId }) => UserId.reconstitute(userId)),
    );
    const completedMap = new Map(completedByUser.map((g) => [g.userId, g.count]));

    const records = totals.map((g) => ({
      userId: g.userId,
      year: week.isoYear,
      week: week.isoWeek,
      totalTodos: g.count,
      completedTodos: completedMap.get(g.userId) ?? 0,
      achievedAt: today,
    }));

    // B. 기록 저장 (모든 유저 — pushEnabled/dedup 무관)
    await this.#dependencies.weeklyAchievementWriter.execute({
      records: records.map((record) => ({ ...record, userId: UserId.reconstitute(record.userId) })),
    });
    return records;
  }
}
