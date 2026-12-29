import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { EngagementTodoCommentLikesModule } from "#api/modules/engagement/todo-comment-likes/engagement-todo-comment-likes.module";
import { NotificationNotificationsModule } from "#api/modules/notification/notifications/notification-notifications.module";
import { NotificationPushDispatchesModule } from "#api/modules/notification/push-dispatches/notification-push-dispatches.module";
import { PlanningTodosQueriesModule } from "#api/modules/planning/todos/planning-todos-queries.module";
import { PlanningTodosModule } from "#api/modules/planning/todos/planning-todos.module";
import { SocialFriendshipsModule } from "#api/modules/social/friendships/social-friendships.module";
import { SocialNudgesQueriesModule } from "#api/modules/social/nudges/social-nudges-queries.module";
import { SocialUserBlocksQueriesModule } from "#api/modules/social/user-blocks/social-user-blocks-queries.module";

import { TodoCommentAccountCleanupPort } from "./application/ports/todo-comment-account-cleanup.port.js";
import { engagementTodoCommentsConfig } from "./engagement-todo-comments.config.js";
import { ENGAGEMENT_TODO_COMMENTS_PROVIDERS } from "./engagement-todo-comments.providers.js";
import { TodoCommentController } from "./presentation/http/v1/todo-comment.controller.js";
import { TodoCommentThreadController } from "./presentation/http/v2/todo-comment-thread.controller.js";

@Module({
  imports: [
    EngagementTodoCommentLikesModule,
    NotificationNotificationsModule,
    NotificationPushDispatchesModule,
    PlanningTodosModule,
    PlanningTodosQueriesModule,
    SocialFriendshipsModule,
    SocialNudgesQueriesModule,
    SocialUserBlocksQueriesModule,
    ConfigModule.forFeature(engagementTodoCommentsConfig),
  ],
  controllers: [TodoCommentController, TodoCommentThreadController],
  providers: [...ENGAGEMENT_TODO_COMMENTS_PROVIDERS],
  exports: [TodoCommentAccountCleanupPort],
})
export class EngagementTodoCommentsModule {}
