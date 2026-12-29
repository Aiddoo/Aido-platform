import { Module } from "@nestjs/common";

import { AccessFeatureGrantsQueriesModule } from "#api/modules/access/feature-grants/access-feature-grants-queries.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { NotificationNotificationsQueriesModule } from "#api/modules/notification/notifications/notification-notifications-queries.module";
import { SocialReminderNudgesQueriesModule } from "#api/modules/social/reminder-nudges/social-reminder-nudges-queries.module";
import { SocialUserBlocksQueriesModule } from "#api/modules/social/user-blocks/social-user-blocks-queries.module";

import { FriendshipEstablisherPort } from "./application/ports/friendship-establisher.port.js";
import { FriendshipSeverancePort } from "./application/ports/friendship-severance.port.js";
import { MutualFriendReaderPort } from "./application/ports/mutual-friend.reader.port.js";
import { FollowController } from "./presentation/http/v1/follow.controller.js";
import { FriendRequestController } from "./presentation/http/v1/friend-request.controller.js";
import { SOCIAL_FRIENDSHIPS_PROVIDERS } from "./social-friendships.providers.js";

@Module({
  imports: [
    AccessFeatureGrantsQueriesModule,
    IdentityUsersQueriesModule,
    NotificationNotificationsQueriesModule,
    SocialReminderNudgesQueriesModule,
    SocialUserBlocksQueriesModule,
  ],
  controllers: [FriendRequestController, FollowController],
  providers: [...SOCIAL_FRIENDSHIPS_PROVIDERS],
  exports: [MutualFriendReaderPort, FriendshipEstablisherPort, FriendshipSeverancePort],
})
export class SocialFriendshipsModule {}
