import type { DateKey } from '@src/shared/date/date-key';

import { type SubscriptionPlan, SubscriptionPlanPolicy } from '../domains/subscription-plan.model';

export interface TrialSchedule {
  /** 알림일이 오늘이거나 지났으면 null이다 */
  reminderDateKey: DateKey | null;
  chargeDateKey: DateKey;
}

/** 오늘 시작하는 체험의 알림일과 첫 결제일. 체험이 없으면 null이다 */
export function findTrialSchedule(plan: SubscriptionPlan, todayKey: DateKey): TrialSchedule | null {
  const chargeDateKey = SubscriptionPlanPolicy.findFreeTrialEndDateKey(plan, todayKey);
  if (chargeDateKey == null) {
    return null;
  }
  return {
    reminderDateKey: SubscriptionPlanPolicy.findFreeTrialReminderDateKey(plan, todayKey),
    chargeDateKey,
  };
}

/** 체험 요금제로 바꿔 일정이 새로 나타날 때만 손끝으로 알린다. `wasVisible`이 null이면 처음 확인하는 때다 */
export function shouldBuzzOnTrialSchedule(wasVisible: boolean | null, isVisible: boolean): boolean {
  return wasVisible === false && isVisible;
}
