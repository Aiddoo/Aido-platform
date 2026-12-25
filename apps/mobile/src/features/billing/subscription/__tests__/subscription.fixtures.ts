import { defineFixture } from '@src/testing/fixture';

import { type SubscriptionPlan, subscriptionPlanSchema } from '../domains/subscription-plan.model';

export const createSubscriptionPlan = defineFixture(subscriptionPlanSchema, {
  identifier: 'annual',
  planType: 'annual',
  priceString: '₩29,900',
  price: 29_900,
  currencyCode: 'KRW',
  freeTrial: { periodUnit: 'week', periodNumberOfUnits: 2 },
});

export function createMonthlyPlan(overrides?: Partial<SubscriptionPlan>): SubscriptionPlan {
  return createSubscriptionPlan({
    identifier: 'monthly',
    planType: 'monthly',
    priceString: '₩8,900',
    price: 8_900,
    freeTrial: null,
    ...overrides,
  });
}
