import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AccessFeatureGrantsQueriesModule } from "#api/modules/access/feature-grants/access-feature-grants-queries.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { InsightsWeeklyAchievementsQueriesModule } from "#api/modules/insights/weekly-achievements/insights-weekly-achievements-queries.module";
import { PlanningTodosQueriesModule } from "#api/modules/planning/todos/planning-todos-queries.module";
import { DatabaseModule } from "#api/platform/database/database.module";

import { WeatherWeatherReportsModule } from "../../weather/weather-reports/weather-weather-reports.module.js";
import { NotificationNotificationsModule } from "../notifications/notification-notifications.module.js";
import { NotificationPushDispatchesModule } from "../push-dispatches/notification-push-dispatches.module.js";
import { notificationRetentionAssignmentsConfig } from "../retention-assignments/notification-retention-assignments.config.js";
import { TodoReminderSchedulerPort } from "./application/ports/todo-reminder-scheduler.port.js";
import { TimezoneReminderQueueProcessor } from "./infrastructure/jobs/timezone-reminder-queue.processor.js";
import { TimezoneReminderSweepScheduler } from "./infrastructure/jobs/timezone-reminder-sweep.scheduler.js";
import { TodoReminderQueueProcessor } from "./infrastructure/jobs/todo-reminder-queue.processor.js";
import { NotificationRemindersQueriesModule } from "./notification-reminders-queries.module.js";
import {
  NOTIFICATION_REMINDERS_PERSISTENCE_PROVIDERS,
  NOTIFICATION_REMINDERS_USE_CASE_PROVIDERS,
} from "./notification-reminders.providers.js";
import { TodoReminderController } from "./presentation/http/v1/todo-reminder.controller.js";

@Module({
  imports: [
    NotificationRemindersQueriesModule,
    DatabaseModule,
    NotificationNotificationsModule,
    NotificationPushDispatchesModule,
    WeatherWeatherReportsModule,
    InsightsWeeklyAchievementsQueriesModule,
    AccessFeatureGrantsQueriesModule,
    IdentityUsersQueriesModule,
    PlanningTodosQueriesModule,
    ConfigModule.forFeature(notificationRetentionAssignmentsConfig),
  ],
  controllers: [TodoReminderController],
  providers: [
    ...NOTIFICATION_REMINDERS_PERSISTENCE_PROVIDERS,
    ...NOTIFICATION_REMINDERS_USE_CASE_PROVIDERS,
    TimezoneReminderSweepScheduler,
    TimezoneReminderQueueProcessor,
    TodoReminderQueueProcessor,
  ],
  exports: [TodoReminderSchedulerPort],
})
export class NotificationRemindersModule {}
