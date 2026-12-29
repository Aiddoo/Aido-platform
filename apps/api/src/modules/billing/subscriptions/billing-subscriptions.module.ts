import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HttpClientModule } from "@nestjs/http-client";

import { BillingPremiumGrantsModule } from "#api/modules/billing/premium-grants/billing-premium-grants.module";
import { IdentityUsersQueriesModule } from "#api/modules/identity/users/identity-users-queries.module";
import { NotificationNotificationsQueriesModule } from "#api/modules/notification/notifications/notification-notifications-queries.module";
import { NotificationNotificationsModule } from "#api/modules/notification/notifications/notification-notifications.module";
import { NotificationPushDispatchesModule } from "#api/modules/notification/push-dispatches/notification-push-dispatches.module";
import { OperationsAdminNoticesModule } from "#api/modules/operations/admin-notices/operations-admin-notices.module";

import { billingSubscriptionsConfig } from "./billing-subscriptions.config.js";
import { BILLING_SUBSCRIPTIONS_PROVIDERS } from "./billing-subscriptions.providers.js";
import {
  REVENUECAT_HTTP_CLIENT,
  REVENUECAT_TIMEOUT_MS,
} from "./infrastructure/adapters/revenuecat/revenuecat-store-subscription-status.adapter.js";
import { RevenueCatWebhookController } from "./presentation/http/v1/revenuecat-webhook.controller.js";

@Module({
  imports: [
    BillingPremiumGrantsModule,
    IdentityUsersQueriesModule,
    OperationsAdminNoticesModule,
    NotificationNotificationsModule,
    NotificationNotificationsQueriesModule,
    NotificationPushDispatchesModule,
    ConfigModule.forFeature(billingSubscriptionsConfig),
    HttpClientModule.register({
      name: REVENUECAT_HTTP_CLIENT,
      retry: false,
      throwOnHttpError: false,
      timeout: REVENUECAT_TIMEOUT_MS,
    }),
  ],
  controllers: [RevenueCatWebhookController],
  providers: [...BILLING_SUBSCRIPTIONS_PROVIDERS],
})
export class BillingSubscriptionsModule {}
