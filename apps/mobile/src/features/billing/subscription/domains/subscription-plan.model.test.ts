import { createDateKey } from '@src/testing/date-key';

import { createMonthlyPlan, createSubscriptionPlan } from '../__tests__/subscription.fixtures';
import { SubscriptionPlanPolicy } from './subscription-plan.model';

describe('SubscriptionPlanPolicy', () => {
  describe('hasFreeTrial', () => {
    it.each([
      [
        '스토어가 체험을 줄 수 있다고 했으면 true',
        { periodUnit: 'week', periodNumberOfUnits: 2 },
        true,
      ],
      ['자격이 없으면 false', null, false],
    ] as const)('%s를 반환한다', (_case, freeTrial, expected) => {
      // When
      const result = SubscriptionPlanPolicy.hasFreeTrial(createMonthlyPlan({ freeTrial }));

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('getMonthlyPrice', () => {
    it.each([
      [68_000, 5666.67],
      [12_000, 1_000],
      [59.88, 4.99],
      [0.06, 0.01],
      [8.89, 0.74],
    ])('연 %f원은 한 달에 %f원인 셈이다', (annualPrice, expected) => {
      // Given
      const plan = createSubscriptionPlan({ price: annualPrice });

      // When
      const monthlyPrice = SubscriptionPlanPolicy.getMonthlyPrice(plan);

      // Then
      expect(monthlyPrice).toBe(expected);
    });

    it('월간 요금제의 한 달 값은 가격 그대로다', () => {
      // Given
      const plan = createMonthlyPlan({ price: 8_900 });

      // When
      const monthlyPrice = SubscriptionPlanPolicy.getMonthlyPrice(plan);

      // Then
      expect(monthlyPrice).toBe(8_900);
    });
  });

  describe('findFreeTrialEndDateKey', () => {
    it.each([
      ['2주 체험은 14일 뒤에 끝난다', 'week', 2, '2026-11-09', '2026-11-23'],
      ['14일로 실린 2주 체험도 같은 날에 끝난다', 'day', 14, '2026-11-09', '2026-11-23'],
      ['2주 체험은 해를 넘겨 센다', 'week', 2, '2026-12-25', '2027-01-08'],
      ['1주 체험은 7일 뒤에 끝난다', 'week', 1, '2026-11-09', '2026-11-16'],
      ['1개월 체험은 다음 달 같은 날에 끝난다', 'month', 1, '2026-11-09', '2026-12-09'],
      [
        '1월 31일에 시작한 1개월 체험은 평년 2월 말일에 끝난다',
        'month',
        1,
        '2027-01-31',
        '2027-02-28',
      ],
      [
        '윤년 1월 31일에 시작한 1개월 체험은 2월 29일에 끝난다',
        'month',
        1,
        '2028-01-31',
        '2028-02-29',
      ],
      [
        '윤년 2월 29일에 시작한 1년 체험은 다음 해 2월 28일에 끝난다',
        'year',
        1,
        '2028-02-29',
        '2029-02-28',
      ],
      ['7일 체험은 해를 넘겨 센다', 'day', 7, '2026-12-28', '2027-01-04'],
    ] as const)('%s', (_case, periodUnit, periodNumberOfUnits, todayKey, expected) => {
      // Given
      const plan = createSubscriptionPlan({
        freeTrial: { periodUnit, periodNumberOfUnits },
      });

      // When
      const endDateKey = SubscriptionPlanPolicy.findFreeTrialEndDateKey(
        plan,
        createDateKey(todayKey),
      );

      // Then
      expect(endDateKey).toBe(expected);
    });

    it('체험 자격이 없으면 끝나는 날이 없다', () => {
      // When
      const endDateKey = SubscriptionPlanPolicy.findFreeTrialEndDateKey(
        createMonthlyPlan(),
        createDateKey('2026-11-09'),
      );

      // Then
      expect(endDateKey).toBeNull();
    });
  });

  describe('findFreeTrialReminderDateKey', () => {
    it.each([
      ['2주 체험은 11월 23일에 끝나므로 11월 20일', 'week', 2, '2026-11-09', '2026-11-20'],
      ['14일로 실린 2주 체험도 11월 20일', 'day', 14, '2026-11-09', '2026-11-20'],
      ['해를 넘겨 1월 8일에 끝나는 2주 체험은 1월 5일', 'week', 2, '2026-12-25', '2027-01-05'],
      ['1주 체험은 11월 16일에 끝나므로 11월 13일', 'week', 1, '2026-11-09', '2026-11-13'],
      ['윤년 3월 1일에 끝나는 1개월 체험은 2월 27일', 'month', 1, '2028-02-01', '2028-02-27'],
    ] as const)(
      '체험이 끝나기 3일 전을 알림 날로 반환한다: %s',
      (_case, periodUnit, periodNumberOfUnits, todayKey, expected) => {
        // Given
        const plan = createMonthlyPlan({ freeTrial: { periodUnit, periodNumberOfUnits } });

        // When
        const reminderDateKey = SubscriptionPlanPolicy.findFreeTrialReminderDateKey(
          plan,
          createDateKey(todayKey),
        );

        // Then
        expect(reminderDateKey).toBe(expected);
      },
    );

    it.each([
      ['3일 체험이면 알림 날이 오늘이라', 3],
      ['하루 체험이면 알림 날이 지나', 1],
    ] as const)('%s 알림이 없다', (_case, days) => {
      // Given
      const plan = createMonthlyPlan({
        freeTrial: { periodUnit: 'day', periodNumberOfUnits: days },
      });

      // When
      const reminderDateKey = SubscriptionPlanPolicy.findFreeTrialReminderDateKey(
        plan,
        createDateKey('2026-11-09'),
      );

      // Then
      expect(reminderDateKey).toBeNull();
    });
  });

  describe('getAmountDueToday', () => {
    it('체험 자격이 있는 요금제는 오늘 결제가 없다', () => {
      // Given
      const plan = createSubscriptionPlan({
        price: 29_900,
        freeTrial: { periodUnit: 'week', periodNumberOfUnits: 2 },
      });

      // When
      const amount = SubscriptionPlanPolicy.getAmountDueToday(plan);

      // Then
      expect(amount).toBe(0);
    });

    it.each([
      ['체험 자격이 없는 연간', 'annual', 29_900],
      ['체험이 없는 월간', 'monthly', 3_900],
    ] as const)('%s은 가격이 오늘 바로 결제된다', (_case, planType, price) => {
      // Given
      const plan = createMonthlyPlan({ planType, price, freeTrial: null });

      // When
      const amount = SubscriptionPlanPolicy.getAmountDueToday(plan);

      // Then
      expect(amount).toBe(price);
    });
  });
});
