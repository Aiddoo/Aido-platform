import type { Provider } from "@nestjs/common";

import {
  NewCatBadgeReaderPort,
  WeeklyAchievementWriterPort as InsightsWeeklyAchievementWriterPort,
} from "#api/modules/insights/weekly-achievements/insights-weekly-achievements-queries.public";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { ExclusiveRunnerPort } from "#api/shared/application/ports/exclusive-runner.port";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { SweepCursorPort } from "#api/shared/application/ports/sweep-cursor.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { WeatherReportReaderPort } from "../../weather/weather-reports/weather-weather-reports.public.js";
import { PublishNotificationBatchUseCase } from "../notifications/application/use-cases/publish-notification-batch.use-case.js";
import { NotificationHistoryReaderPort } from "../notifications/notification-notifications.public.js";
import { ReEngagementReaderPort } from "./application/ports/re-engagement.reader.port.js";
import { ReminderWeatherReportReaderPort } from "./application/ports/reminder-weather-report.reader.port.js";
import { ScheduledReminderReaderPort } from "./application/ports/scheduled-reminder.reader.port.js";
import { SchedulerPreferenceReaderPort } from "./application/ports/scheduler-preference.reader.port.js";
import { SnoozeNotificationReaderPort } from "./application/ports/snooze-notification.reader.port.js";
import { SnoozeTodoReaderPort } from "./application/ports/snooze-todo.reader.port.js";
import { TimezoneReminderEnqueuerPort } from "./application/ports/timezone-reminder-enqueuer.port.js";
import { TodoReminderSchedulerPort } from "./application/ports/todo-reminder-scheduler.port.js";
import { TodoReminderSnoozeSchedulerPort } from "./application/ports/todo-reminder-snooze-scheduler.port.js";
import { TodoReminderReaderPort } from "./application/ports/todo-reminder.reader.port.js";
import { TodoSeriesOwnerDormancyPort } from "./application/ports/todo-series-owner-dormancy.port.js";
import { WeatherBriefingTodoReaderPort } from "./application/ports/weather-briefing-todo.reader.port.js";
import { WeatherReminderReaderPort } from "./application/ports/weather-reminder.reader.port.js";
import { WeeklyAchievementStatsReaderPort } from "./application/ports/weekly-achievement-stats.reader.port.js";
import { WeeklyAchievementWriterPort } from "./application/ports/weekly-achievement-writer.port.js";
import { CatchUpChangedReminderHourUseCase } from "./application/use-cases/catch-up-changed-reminder-hour.use-case.js";
import { DeliverQueuedSocialDigestUseCase } from "./application/use-cases/deliver-queued-social-digest.use-case.js";
import { DispatchDueRemindersUseCase } from "./application/use-cases/dispatch-due-reminders.use-case.js";
import { RecordReminderLateSkipUseCase } from "./application/use-cases/record-reminder-late-skip.use-case.js";
import { RetryTimezoneReminderGroupUseCase } from "./application/use-cases/retry-timezone-reminder-group.use-case.js";
import { SendEveningReminderUseCase } from "./application/use-cases/send-evening-reminder.use-case.js";
import { SendLunchNudgeUseCase } from "./application/use-cases/send-lunch-nudge.use-case.js";
import { SendMonthlyReportUseCase } from "./application/use-cases/send-monthly-report.use-case.js";
import { SendMorningReminderUseCase } from "./application/use-cases/send-morning-reminder.use-case.js";
import { SendNudgeSuggestUseCase } from "./application/use-cases/send-nudge-suggest.use-case.js";
import { SendOnboardingUseCase } from "./application/use-cases/send-onboarding.use-case.js";
import { SendSocialDigestUseCase } from "./application/use-cases/send-social-digest.use-case.js";
import { SendStreakAtRiskUseCase } from "./application/use-cases/send-streak-at-risk.use-case.js";
import { SendWeatherEveningUseCase } from "./application/use-cases/send-weather-evening.use-case.js";
import { SendWeatherLocationNoticeUseCase } from "./application/use-cases/send-weather-location-notice.use-case.js";
import { SendWeatherMorningUseCase } from "./application/use-cases/send-weather-morning.use-case.js";
import { SendWeeklyAchievementUseCase } from "./application/use-cases/send-weekly-achievement.use-case.js";
import { SendWeeklyReportUseCase } from "./application/use-cases/send-weekly-report.use-case.js";
import { SendWinbackUseCase } from "./application/use-cases/send-winback.use-case.js";
import { SnoozeTodoReminderUseCase } from "./application/use-cases/snooze-todo-reminder.use-case.js";
import { SweepTimezoneRemindersUseCase } from "./application/use-cases/sweep-timezone-reminders.use-case.js";
import { CachedSchedulerPreferenceReader } from "./infrastructure/adapters/cached-scheduler-preference.reader.js";
import { InboxSnoozeNotificationAdapter } from "./infrastructure/adapters/inbox-snooze-notification.adapter.js";
import { PlanningSnoozeTodoAdapter } from "./infrastructure/adapters/planning-snooze-todo.adapter.js";
import { PlanningWeatherBriefingTodoAdapter } from "./infrastructure/adapters/planning-weather-briefing-todo.adapter.js";
import { TodoSeriesOwnerDormancyAdapter } from "./infrastructure/adapters/todo-series-owner-dormancy.adapter.js";
import { TodoReminderSchedulerAdapter } from "./infrastructure/jobs/todo-reminder-scheduler.adapter.js";
import { TodoReminderSnoozeSchedulerAdapter } from "./infrastructure/jobs/todo-reminder-snooze-scheduler.adapter.js";
import { DrizzleReEngagementReader } from "./infrastructure/persistence/drizzle-re-engagement.reader.js";
import { DrizzleScheduledReminderReader } from "./infrastructure/persistence/drizzle-scheduled-reminder.reader.js";
import { DrizzleSchedulerPreferenceReader } from "./infrastructure/persistence/drizzle-scheduler-preference.reader.js";
import { DrizzleTodoReminderReader } from "./infrastructure/persistence/drizzle-todo-reminder.reader.js";
import { DrizzleWeatherReminderReader } from "./infrastructure/persistence/drizzle-weather-reminder.reader.js";
import { DrizzleWeeklyAchievementStatsReader } from "./infrastructure/persistence/drizzle-weekly-achievement-stats.reader.js";

// 읽기 포트는 계약별로 나뉘고 DB 접근은 Drizzle 어댑터 하나에 모인다
export const NOTIFICATION_REMINDERS_PERSISTENCE_PROVIDERS = [
  { provide: WeatherBriefingTodoReaderPort, useClass: PlanningWeatherBriefingTodoAdapter },
  { provide: ScheduledReminderReaderPort, useClass: DrizzleScheduledReminderReader },
  { provide: ReEngagementReaderPort, useClass: DrizzleReEngagementReader },
  { provide: WeatherReminderReaderPort, useClass: DrizzleWeatherReminderReader },
  { provide: WeeklyAchievementStatsReaderPort, useClass: DrizzleWeeklyAchievementStatsReader },
  { provide: TodoReminderReaderPort, useClass: DrizzleTodoReminderReader },
  DrizzleSchedulerPreferenceReader,
  { provide: SchedulerPreferenceReaderPort, useClass: CachedSchedulerPreferenceReader },
  { provide: TodoSeriesOwnerDormancyPort, useClass: TodoSeriesOwnerDormancyAdapter },
  { provide: TodoReminderSchedulerPort, useClass: TodoReminderSchedulerAdapter },
  { provide: SnoozeTodoReaderPort, useClass: PlanningSnoozeTodoAdapter },
  { provide: SnoozeNotificationReaderPort, useClass: InboxSnoozeNotificationAdapter },
  { provide: TodoReminderSnoozeSchedulerPort, useClass: TodoReminderSnoozeSchedulerAdapter },
  // 날씨 알림은 화면과 같은 v2 리포트·칸 캐시를 weather Context의 공개 capability로 읽는다
  {
    provide: ReminderWeatherReportReaderPort,
    inject: [WeatherReportReaderPort],
    useFactory: (
      reader: Pick<WeatherReportReaderPort, "readReports">,
    ): ReminderWeatherReportReaderPort => ({
      readReports: (requests, now) => reader.readReports({ requests, now }),
    }),
  },
  {
    provide: WeeklyAchievementWriterPort,
    inject: [InsightsWeeklyAchievementWriterPort],
    useFactory: (
      writer: Pick<InsightsWeeklyAchievementWriterPort, "record">,
    ): WeeklyAchievementWriterPort => ({
      execute: ({ records }) =>
        writer.record(
          records.map((record) => ({
            ...record,
            achievedAt: record.achievedAt.toZonedDateTime("UTC").toInstant(),
          })),
        ),
    }),
  },
] satisfies Provider[];

export const NOTIFICATION_REMINDERS_USE_CASE_PROVIDERS = [
  provideUseCase(SendMorningReminderUseCase, {
    translator: MessageTranslatorPort,
    reader: ScheduledReminderReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    clock: ClockPort,
    logger: loggerFor(SendMorningReminderUseCase),
  }),
  provideUseCase(SendEveningReminderUseCase, {
    translator: MessageTranslatorPort,
    reader: ScheduledReminderReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(SendEveningReminderUseCase),
  }),
  provideUseCase(SendLunchNudgeUseCase, {
    translator: MessageTranslatorPort,
    reader: ScheduledReminderReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendLunchNudgeUseCase),
  }),
  provideUseCase(SendWeeklyReportUseCase, {
    translator: MessageTranslatorPort,
    reader: ScheduledReminderReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendWeeklyReportUseCase),
  }),
  provideUseCase(SendMonthlyReportUseCase, {
    translator: MessageTranslatorPort,
    reader: ScheduledReminderReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendMonthlyReportUseCase),
  }),
  provideUseCase(SendWeeklyAchievementUseCase, {
    translator: MessageTranslatorPort,
    reader: WeeklyAchievementStatsReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    weeklyAchievementWriter: WeeklyAchievementWriterPort,
    newCatBadgeReader: NewCatBadgeReaderPort,
    logger: loggerFor(SendWeeklyAchievementUseCase),
  }),
  provideUseCase(SendWinbackUseCase, {
    translator: MessageTranslatorPort,
    reader: ReEngagementReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendWinbackUseCase),
  }),
  provideUseCase(SendNudgeSuggestUseCase, {
    translator: MessageTranslatorPort,
    reader: ReEngagementReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendNudgeSuggestUseCase),
  }),
  provideUseCase(SendOnboardingUseCase, {
    translator: MessageTranslatorPort,
    reader: ReEngagementReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendOnboardingUseCase),
  }),
  provideUseCase(SendSocialDigestUseCase, {
    translator: MessageTranslatorPort,
    reader: ReEngagementReaderPort,
    preferenceReader: SchedulerPreferenceReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendSocialDigestUseCase),
  }),
  provideUseCase(SendStreakAtRiskUseCase, {
    translator: MessageTranslatorPort,
    reader: ReEngagementReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    logger: loggerFor(SendStreakAtRiskUseCase),
  }),
  provideUseCase(SendWeatherLocationNoticeUseCase, {
    translator: MessageTranslatorPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
  }),
  provideUseCase(SendWeatherMorningUseCase, {
    translator: MessageTranslatorPort,
    reader: WeatherReminderReaderPort,
    todoReader: WeatherBriefingTodoReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    locationNotice: SendWeatherLocationNoticeUseCase,
    weatherReportReader: ReminderWeatherReportReaderPort,
    clock: ClockPort,
    logger: loggerFor(SendWeatherMorningUseCase),
  }),
  provideUseCase(SendWeatherEveningUseCase, {
    translator: MessageTranslatorPort,
    reader: WeatherReminderReaderPort,
    notificationPublisher: PublishNotificationBatchUseCase,
    notificationHistoryReader: NotificationHistoryReaderPort,
    locationNotice: SendWeatherLocationNoticeUseCase,
    weatherReportReader: ReminderWeatherReportReaderPort,
    clock: ClockPort,
    logger: loggerFor(SendWeatherEveningUseCase),
  }),
  provideUseCase(SnoozeTodoReminderUseCase, {
    todoReader: SnoozeTodoReaderPort,
    notificationReader: SnoozeNotificationReaderPort,
    snoozeScheduler: TodoReminderSnoozeSchedulerPort,
    clock: ClockPort,
    logger: loggerFor(SnoozeTodoReminderUseCase),
  }),
  provideUseCase(DispatchDueRemindersUseCase, {
    enqueuer: TimezoneReminderEnqueuerPort,
    morningReminder: SendMorningReminderUseCase,
    eveningReminder: SendEveningReminderUseCase,
    weeklyReport: SendWeeklyReportUseCase,
    monthlyReport: SendMonthlyReportUseCase,
    weeklyAchievement: SendWeeklyAchievementUseCase,
    winback: SendWinbackUseCase,
    nudgeSuggest: SendNudgeSuggestUseCase,
    lunchNudge: SendLunchNudgeUseCase,
    streakAtRisk: SendStreakAtRiskUseCase,
    onboarding: SendOnboardingUseCase,
    weatherMorning: SendWeatherMorningUseCase,
    weatherEvening: SendWeatherEveningUseCase,
  }),
  provideUseCase(SweepTimezoneRemindersUseCase, {
    preferenceReader: SchedulerPreferenceReaderPort,
    dueReminders: DispatchDueRemindersUseCase,
    enqueuer: TimezoneReminderEnqueuerPort,
    unitOfWork: UnitOfWorkPort,
    sweepCursor: SweepCursorPort,
    exclusiveRunner: ExclusiveRunnerPort,
    clock: ClockPort,
    logger: loggerFor(SweepTimezoneRemindersUseCase),
    alert: OperationalAlertPort,
  }),
  provideUseCase(RetryTimezoneReminderGroupUseCase, {
    dueReminders: DispatchDueRemindersUseCase,
    exclusiveRunner: ExclusiveRunnerPort,
    clock: ClockPort,
    logger: loggerFor(RetryTimezoneReminderGroupUseCase),
  }),
  provideUseCase(RecordReminderLateSkipUseCase, {
    logger: loggerFor(RecordReminderLateSkipUseCase),
    alert: OperationalAlertPort,
  }),
  provideUseCase(CatchUpChangedReminderHourUseCase, {
    clock: ClockPort,
    morningReminder: SendMorningReminderUseCase,
    eveningReminder: SendEveningReminderUseCase,
    logger: loggerFor(CatchUpChangedReminderHourUseCase),
  }),
  provideUseCase(DeliverQueuedSocialDigestUseCase, {
    clock: ClockPort,
    socialDigest: SendSocialDigestUseCase,
    logger: loggerFor(DeliverQueuedSocialDigestUseCase),
  }),
] satisfies Provider[];
