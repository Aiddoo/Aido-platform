import type { NewCatBadgeReaderPort } from "#api/modules/insights/weekly-achievements/insights-weekly-achievements-queries.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createWeeklyAchievementNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { supportsCatBadges } from "../../../shared/domain/notification-client-capability.domain-service.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { previousIsoWeekOf } from "../../domain/reminder-day.domain-service.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { WeeklyAchievementStatsReaderPort } from "../ports/weekly-achievement-stats.reader.port.js";
import type { WeeklyAchievementWriterPort } from "../ports/weekly-achievement-writer.port.js";
import type {
  WeeklyTodoDaysReadModel,
  WeeklyAchievementRecipientReadModel,
} from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface AchievementWeek {
  readonly isoYear: number;
  readonly isoWeek: number;
}

interface WeeklyAchievementStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: WeeklyAchievementStatsReaderPort;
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
    for await (const records of readRecipientPages(
      (page) => this.#dependencies.reader.groupTodoDaysByUser(params, page),
      ({ userId }) => userId,
    )) {
      // 푸시를 받지 않는 사용자도 주간 달성 기록은 남긴다.
      await this.#dependencies.weeklyAchievementWriter.execute({
        records: records.map(({ userId, totalTodos, completedTodos }) => ({
          userId: UserId.reconstitute(userId),
          year: week.isoYear,
          week: week.isoWeek,
          totalTodos,
          completedTodos,
          achievedAt: today,
        })),
      });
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
    records: readonly WeeklyTodoDaysReadModel[],
    { week, today }: { readonly week: AchievementWeek; readonly today: Temporal.PlainDate },
  ): Promise<number> {
    const completedUserIds = records
      .filter(({ completedTodos }) => completedTodos > 0)
      .map(({ userId }) => UserId.reconstitute(userId));

    if (completedUserIds.length === 0) {
      return 0;
    }
    const freeRecipients = await this.#dependencies.reader.listFreeRecipients(completedUserIds);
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
        finalRecords.map((record) => UserId.reconstitute(record.userId)),
      ),
      this.#listNewCatBadgeUserIds(recipients, week),
    ]);
    const notifications = finalRecords.map((record) => {
      const message = createWeeklyAchievementNotificationMessage({
        translator: this.#dependencies.translator,
        completedCount: record.completedTodos,
        totalCount: record.totalTodos,
        hasNewCatBadge: newCatBadgeUserIds.has(record.userId),
        locale: localeOf(record.userId),
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.WEEKLY_ACHIEVEMENT,
          recipientId: record.userId,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: record.userId,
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
}
