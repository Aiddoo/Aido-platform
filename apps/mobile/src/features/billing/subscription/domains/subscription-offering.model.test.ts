import { createMonthlyPlan, createSubscriptionPlan } from '../__tests__/subscription.fixtures';
import {
  calculateAnnualDiscountPercent,
  type SubscriptionOffering,
  SubscriptionOfferingPolicy,
} from './subscription-offering.model';

const monthly = createMonthlyPlan();
const annual = createSubscriptionPlan();
const offering: SubscriptionOffering = { plans: [monthly, annual] };

describe('calculateAnnualDiscountPercent', () => {
  it.each([
    // 1 - 11,941 / 12,000 = 0.49%
    [11_941, 0],
    // 1 - 11,940 / 12,000 = 0.5%
    [11_940, 1],
  ])('월 1,000원에 연 %i원이면 반올림해 %i%%다', (annualPrice, expected) => {
    // When
    const percent = calculateAnnualDiscountPercent({ monthlyPrice: 1_000, annualPrice });

    // Then
    expect(percent).toBe(expected);
  });
});

describe('SubscriptionOfferingPolicy', () => {
  describe('findSelectedPlan', () => {
    it('고르지 않았으면 연간을 고른 것으로 본다', () => {
      // When
      const plan = SubscriptionOfferingPolicy.findSelectedPlan(offering, undefined);

      // Then
      expect(plan).toBe(annual);
    });

    it('연간이 없으면 첫 요금제를 고른 것으로 본다', () => {
      // Given
      const monthlyOnly = { ...offering, plans: [monthly] };

      // When
      const plan = SubscriptionOfferingPolicy.findSelectedPlan(monthlyOnly, undefined);

      // Then
      expect(plan).toBe(monthly);
    });

    it('고른 요금제가 있으면 그것을 반환한다', () => {
      // When
      const plan = SubscriptionOfferingPolicy.findSelectedPlan(offering, 'monthly');

      // Then
      expect(plan).toBe(monthly);
    });

    it('고른 요금제가 판매에서 빠졌으면 없는 값을 반환한다', () => {
      // When
      const plan = SubscriptionOfferingPolicy.findSelectedPlan(offering, 'old-plan');

      // Then
      expect(plan).toBeNull();
    });
  });

  describe('findPlanByType', () => {
    it.each(['monthly', 'annual'] as const)('%s 요금제를 찾아 반환한다', (planType) => {
      // When
      const plan = SubscriptionOfferingPolicy.findPlanByType(offering, planType);

      // Then
      expect(plan?.planType).toBe(planType);
    });

    it('그 종류의 요금제가 판매에서 빠졌으면 없는 값을 반환한다', () => {
      // When
      const plan = SubscriptionOfferingPolicy.findPlanByType(
        { ...offering, plans: [monthly] },
        'annual',
      );

      // Then
      expect(plan).toBeNull();
    });
  });

  describe('findAnnualDiscountPercent', () => {
    it('연간이 월간 12번보다 싸면 할인율을 반올림해 준다', () => {
      // Given
      const discounted = {
        plans: [createMonthlyPlan({ price: 8_900 }), createSubscriptionPlan({ price: 68_000 })],
      };

      // When
      const percent = SubscriptionOfferingPolicy.findAnnualDiscountPercent(discounted);

      // Then
      // 1 - 68,000 / 106,800 = 36.3%
      expect(percent).toBe(36);
    });

    it.each([
      ['같으면', 12_000],
      ['비싸면', 13_000],
    ])('연간이 월간 12번과 %s 할인이 없다', (_case, annualPrice) => {
      // Given
      const notDiscounted = {
        plans: [
          createMonthlyPlan({ price: 1_000 }),
          createSubscriptionPlan({ price: annualPrice }),
        ],
      };

      // When
      const percent = SubscriptionOfferingPolicy.findAnnualDiscountPercent(notDiscounted);

      // Then
      expect(percent).toBeNull();
    });

    it('견줄 월간이 판매에서 빠졌으면 할인을 말하지 않는다', () => {
      // When
      const percent = SubscriptionOfferingPolicy.findAnnualDiscountPercent({ plans: [annual] });

      // Then
      expect(percent).toBeNull();
    });
  });
});
