import { Module } from "@nestjs/common";

import { AccessQuotaChargesModule } from "#api/modules/access/quota-charges/access-quota-charges.module";
import { PlanningTodoCategoriesQueriesModule } from "#api/modules/planning/todo-categories/planning-todo-categories-queries.module";
import { SocialCheersModule } from "#api/modules/social/cheers/social-cheers.module";
import { SocialFriendshipsModule } from "#api/modules/social/friendships/social-friendships.module";
import { SocialNudgesModule } from "#api/modules/social/nudges/social-nudges.module";

import { AccessFeatureGrantsQueriesModule } from "./access-feature-grants-queries.module.js";
import { ACCESS_FEATURE_GRANTS_PROVIDERS } from "./access-feature-grants.providers.js";
import { EntitlementController } from "./presentation/http/v1/entitlement.controller.js";

// 권한 현황(GET /v1/entitlements)은 social·planning이 센 사용량을 읽는다. 그 Context들은 queries Module만 import한다
@Module({
  imports: [
    AccessFeatureGrantsQueriesModule,
    AccessQuotaChargesModule,
    SocialCheersModule,
    SocialNudgesModule,
    SocialFriendshipsModule,
    PlanningTodoCategoriesQueriesModule,
  ],
  controllers: [EntitlementController],
  providers: [...ACCESS_FEATURE_GRANTS_PROVIDERS],
})
export class AccessFeatureGrantsModule {}
