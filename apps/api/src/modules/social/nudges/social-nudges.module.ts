import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AccessFeatureGrantsQueriesModule } from "#api/modules/access/feature-grants/access-feature-grants-queries.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { NotificationNotificationsQueriesModule } from "#api/modules/notification/notifications/notification-notifications-queries.module";
import { NotificationNotificationsModule } from "#api/modules/notification/notifications/notification-notifications.module";
import { NotificationPushDispatchesModule } from "#api/modules/notification/push-dispatches/notification-push-dispatches.module";
import { PlanningTodosQueriesModule } from "#api/modules/planning/todos/planning-todos-queries.module";
import { SocialFriendshipsModule } from "#api/modules/social/friendships/social-friendships.module";

import { NudgeCountCachePort } from "./application/ports/nudge-count-cache.port.js";
import { NudgeUsageReaderPort } from "./application/ports/nudge-usage.reader.port.js";
import { NudgeInteractionController } from "./presentation/http/v1/nudge-interaction.controller.js";
import { NudgeController } from "./presentation/http/v1/nudge.controller.js";
import { socialNudgesConfig } from "./social-nudges.config.js";
import { SOCIAL_NUDGES_PROVIDERS } from "./social-nudges.providers.js";

@Module({
  imports: [
    AccessFeatureGrantsQueriesModule,
    IdentityUsersQueriesModule,
    PlanningTodosQueriesModule,
    SocialFriendshipsModule,
    NotificationNotificationsModule,
    NotificationNotificationsQueriesModule,
    NotificationPushDispatchesModule,
    ConfigModule.forFeature(socialNudgesConfig),
  ],
  controllers: [NudgeController, NudgeInteractionController],
  providers: [...SOCIAL_NUDGES_PROVIDERS],
  exports: [NudgeUsageReaderPort, NudgeCountCachePort],
})
export class SocialNudgesModule {}
