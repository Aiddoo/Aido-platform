import { defineConfig } from "#api/platform/config/define-config";
import { storeReviewSchema } from "#api/platform/config/schemas/store-review.schema";

export const identityStoreReviewConfig = defineConfig(
  "identityStoreReview",
  storeReviewSchema.transform((env) => ({
    accountIds: new Set(env.STORE_REVIEW_ACCOUNT_IDS),
  })),
  (env) => ({ STORE_REVIEW_ACCOUNT_IDS: env.STORE_REVIEW_ACCOUNT_IDS }),
);
