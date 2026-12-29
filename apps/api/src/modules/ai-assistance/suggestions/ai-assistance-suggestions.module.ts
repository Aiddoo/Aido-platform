import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AccessQuotaChargesModule } from "#api/modules/access/quota-charges/access-quota-charges.module";
import { IdentityUserPreferencesModule } from "#api/modules/identity/user-preferences/identity-user-preferences.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { NotificationNotificationsModule } from "#api/modules/notification/notifications/notification-notifications.module";
import { PlanningTodosQueriesModule } from "#api/modules/planning/todos/planning-todos-queries.module";
import { PlanningTodosModule } from "#api/modules/planning/todos/planning-todos.module";

import { AiAssistanceAiGenerationsModule } from "../ai-generations/ai-assistance-ai-generations.module.js";
import { AiAssistanceParsedDraftsModule } from "../parsed-drafts/ai-assistance-parsed-drafts.module.js";
import { aiAssistanceSuggestionsConfig } from "./ai-assistance-suggestions.config.js";
import { AI_ASSISTANCE_SUGGESTIONS_PROVIDERS } from "./ai-assistance-suggestions.providers.js";
import { AiSuggestionController } from "./presentation/http/v1/ai-suggestion.controller.js";

/**
 * 사용자의 할 일 패턴을 분석해 반복 할 일을 제안한다. 매시 정각 디스패치가 현지 제안 창(09시대) 사용자마다
 * 분석 작업을 등록하고, 새 제안이 생기면 알림을 보낸다. 수락하면 같은 트랜잭션에 반복 할 일을 만든다.
 */
@Module({
  imports: [
    ConfigModule.forFeature(aiAssistanceSuggestionsConfig),
    AccessQuotaChargesModule,
    IdentityUserPreferencesModule,
    IdentityUsersQueriesModule,
    AiAssistanceAiGenerationsModule,
    AiAssistanceParsedDraftsModule,
    NotificationNotificationsModule,
    PlanningTodosQueriesModule,
    PlanningTodosModule,
  ],
  controllers: [AiSuggestionController],
  providers: [...AI_ASSISTANCE_SUGGESTIONS_PROVIDERS],
})
export class AiAssistanceSuggestionsModule {}
