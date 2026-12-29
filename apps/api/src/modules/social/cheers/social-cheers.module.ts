import { Module } from "@nestjs/common";

import { AccessFeatureGrantsQueriesModule } from "#api/modules/access/feature-grants/access-feature-grants-queries.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { NotificationNotificationsQueriesModule } from "#api/modules/notification/notifications/notification-notifications-queries.module";
import { SocialFriendshipsModule } from "#api/modules/social/friendships/social-friendships.module";

import { CheerCountCachePort } from "./application/ports/cheer-count-cache.port.js";
import { CheerUsageReaderPort } from "./application/ports/cheer-usage.reader.port.js";
import { CheerController } from "./presentation/http/v1/cheer.controller.js";
import { SOCIAL_CHEERS_PROVIDERS } from "./social-cheers.providers.js";

@Module({
  imports: [
    AccessFeatureGrantsQueriesModule,
    IdentityUsersQueriesModule,
    SocialFriendshipsModule,
    NotificationNotificationsQueriesModule,
  ],
  controllers: [CheerController],
  providers: [...SOCIAL_CHEERS_PROVIDERS],
  exports: [CheerUsageReaderPort, CheerCountCachePort],
})
export class SocialCheersModule {}
