import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import { type PlanType } from '@src/shared/domains/plan-type.model';
import { z } from 'zod';

import { type SubscriptionPlan, subscriptionPlanSchema } from './subscription-plan.model';

export const subscriptionOfferingSchema = z.object({
  plans: z.array(subscriptionPlanSchema),
});
export type SubscriptionOffering = z.infer<typeof subscriptionOfferingSchema>;

/** 월간 결제를 12번 한 값 대비 연간 결제가 얼마나 싼지(%) */
export function calculateAnnualDiscountPercent({
  monthlyPrice,
  annualPrice,
}: {
  monthlyPrice: number;
  annualPrice: number;
}): number {
  return Math.round((1 - annualPrice / (monthlyPrice * MONTHS_PER_YEAR)) * 100);
}

export const SubscriptionOfferingPolicy = {
  findPlanByType(offering: SubscriptionOffering, planType: PlanType): SubscriptionPlan | null {
    return offering.plans.find((plan) => plan.planType === planType) ?? null;
  },

  /** 고르지 않았으면 연간, 연간이 없으면 첫 요금제다. 고른 요금제가 판매에서 빠졌으면 null이다 */
  findSelectedPlan(
    offering: SubscriptionOffering,
    chosenPlanId: string | undefined,
  ): SubscriptionPlan | null {
    if (chosenPlanId != null) {
      return offering.plans.find((plan) => plan.identifier === chosenPlanId) ?? null;
    }
    return this.findPlanByType(offering, 'annual') ?? offering.plans[0] ?? null;
  },

  /** 견줄 월간·연간이 없거나 연간이 더 싸지 않으면 null이다 */
  findAnnualDiscountPercent(offering: SubscriptionOffering): number | null {
    const monthlyPlan = this.findPlanByType(offering, 'monthly');
    const annualPlan = this.findPlanByType(offering, 'annual');
    if (monthlyPlan == null || annualPlan == null) {
      return null;
    }
    const discountPercent = calculateAnnualDiscountPercent({
      monthlyPrice: monthlyPlan.price,
      annualPrice: annualPlan.price,
    });
    return 0 < discountPercent ? discountPercent : null;
  },
};
