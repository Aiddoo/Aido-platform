import {
  PREMIUM_GRANT_ENDING_NOTICE_DAYS,
  PREMIUM_RENEWAL_NOTICE_DAYS,
  PREMIUM_SOURCE,
  PREMIUM_TRIAL_ENDING_NOTICE_DAYS,
} from '@aido/api/vocabulary';
import { hasInstantPassed, type Instant, instantSchema, toEpochMs } from '@src/shared/date/instant';
import { calculateCalendarDaysLeft } from '@src/shared/date/zoned';
import { planTypeSchema } from '@src/shared/domains/plan-type.model';
import { match } from 'ts-pattern';
import { z } from 'zod';

export const premiumAccessSchema = z.object({
  source: z.enum(PREMIUM_SOURCE).nullable(),
  /** 쌓아 둔 보상까지 모두 이어 붙인 프리미엄의 끝(서버 premiumEndsAt) */
  endsAt: instantSchema.nullable(),
  /** 지금 출처(스토어 구독 또는 진행 중인 보상 기간)만 끝나는 시각(서버 premiumPeriodEndsAt) */
  periodEndsAt: instantSchema.nullable(),
  /** 결제가 실패해 스토어가 다시 시도하는 동안(결제 유예)의 끝(서버 premiumBillingGraceEndsAt). 유예 중이 아니면 null */
  billingGraceEndsAt: instantSchema.nullable(),
  willRenew: z.boolean(),
  /** 스토어 구독이 무료 체험 기간인지(서버 premiumIsTrial). 체험 끝은 periodEndsAt이다 */
  isTrial: z.boolean(),
  /** 지금 기간이 끝난 뒤 받은 순서대로 이어서 시작하는 보상 일수. 출처와 상관없이 있을 수 있다 */
  bankedDays: z.int().nonnegative(),
  /** 프리미엄이 아닐 때 최근 PREMIUM_GRANT_ENDED_WINDOW_DAYS일 안에 끝난 마지막 보상 기간의 끝. 그 뒤로는 서버가 null로 보낸다 */
  grantEndedAt: instantSchema.nullable(),
  /** 지금 기간을 정하는 스토어 구독의 요금제(체험이면 체험 뒤 요금제). 모르면 null */
  planType: planTypeSchema.nullable(),
});
export type PremiumAccess = z.infer<typeof premiumAccessSchema>;

/** 지금 기간 끝에 일어나는 결제. 자동 갱신 중인데 끝이 지났으면 스토어 갱신이 서버에 아직 반영되지 않았다(최대 유예 3시간) */
export type PremiumBilling =
  /** 결제가 확인되지 않았다. 이 시각까지 결제 수단을 고치면 구독이 이어진다 */
  | { type: 'unconfirmed'; date: Instant }
  | { type: 'renews'; date: Instant }
  | { type: 'renewalPending' }
  | { type: 'ends'; date: Instant };

/** 쌓아 둔 보상. 자동 갱신 중이거나 결제 유예 중이면 시작·끝이 밀릴 수 있어 둘 다 모른다(null) */
interface BankedReward {
  days: number;
  startsAt: Instant | null;
  endsAt: Instant | null;
}

/** 지금 기간이 끝난 뒤. 자동 갱신(쌓아 둔 보상은 그 뒤로 밀린다), 쌓아 둔 보상이 이어짐, 무료로 돌아감 */
type PremiumAfterPeriod =
  | { type: 'renews'; bankedDays: number }
  | { type: 'reward'; days: number; startsAt: Instant | null }
  | { type: 'free'; date: Instant };

interface DaysLeftWindow {
  now: Instant;
  timezone: string;
  maxDays: number;
}

/** 서버 알림과 같은 날수로 센다. 이미 끝난 시각이면 "곧"이 아니라 끝난 것이라 null이다 */
function findDaysLeftWithin(
  endsAt: Instant,
  { now, timezone, maxDays }: DaysLeftWindow,
): number | null {
  if (hasInstantPassed(endsAt, now)) {
    return null;
  }
  const daysLeft = calculateCalendarDaysLeft(endsAt, now, timezone);
  return daysLeft <= maxDays ? daysLeft : null;
}

function isSameInstant(a: Instant | null, b: Instant | null) {
  return a === b || (a != null && b != null && toEpochMs(a) === toEpochMs(b));
}

export const PremiumAccessPolicy = {
  /** 스토어 구독으로 프리미엄을 쓰는 중이라 구독을 다시 권하지 않는다 */
  isStoreSubscribed(access: PremiumAccess): boolean {
    return access.source === PREMIUM_SOURCE.STORE;
  },

  /** 스토어 결제가 실패해 다시 시도하는 동안의 끝. 유예가 아니면 null이다 */
  findBillingGraceEndsAt(access: PremiumAccess): Instant | null {
    return this.isStoreSubscribed(access) ? access.billingGraceEndsAt : null;
  },

  /** 스토어가 해지도 함께 알려 유예 중에도 willRenew는 false일 수 있다 */
  isInBillingGrace(access: PremiumAccess): boolean {
    return this.findBillingGraceEndsAt(access) != null;
  },

  /** 서버는 STORE일 때만 체험이라고 보낸다. 출처가 바뀐 캐시가 섞여도 스토어 구독일 때만 체험으로 보고, 첫 결제가 실패한 유예는 체험이 끝난 뒤다 */
  isTrial(access: PremiumAccess): boolean {
    return this.isStoreSubscribed(access) && access.isTrial && !this.isInBillingGrace(access);
  },

  isGrantOnly(access: PremiumAccess): boolean {
    return access.source === PREMIUM_SOURCE.GRANT;
  },

  hasBankedDays(access: PremiumAccess): boolean {
    return access.bankedDays > 0;
  },

  /** 구독이 이어지면 지금 기간 끝이 밀린다. 결제 유예 중에는 해지로 보여도 결제 수단을 고치면 이어진다 */
  canPeriodExtend(access: PremiumAccess): boolean {
    return access.willRenew || this.isInBillingGrace(access);
  },

  findDaysLeft(access: PremiumAccess, now: Instant, timezone: string): number | null {
    return access.endsAt == null ? null : calculateCalendarDaysLeft(access.endsAt, now, timezone);
  },

  /** 이어질 길(자동 갱신, 결제 유예, 쌓아 둔 보상) 없이 곧 끝날 때 남은 달력 일수. 그 밖에는 null이다 */
  findExpiringSoonDaysLeft(access: PremiumAccess, now: Instant, timezone: string): number | null {
    if (access.endsAt == null || this.canPeriodExtend(access) || this.hasBankedDays(access)) {
      return null;
    }
    return findDaysLeftWithin(access.endsAt, {
      now,
      timezone,
      maxDays: PREMIUM_GRANT_ENDING_NOTICE_DAYS,
    });
  },

  /** 자동 갱신과 상관없이 체험 끝(=첫 결제일)이 가까울 때 남은 달력 일수. 그 밖에는 null이다 */
  findTrialEndingSoonDaysLeft(
    access: PremiumAccess,
    now: Instant,
    timezone: string,
  ): number | null {
    if (!this.isTrial(access) || access.periodEndsAt == null) {
      return null;
    }
    return findDaysLeftWithin(access.periodEndsAt, {
      now,
      timezone,
      maxDays: PREMIUM_TRIAL_ENDING_NOTICE_DAYS,
    });
  },

  /** 자동 갱신되는 연간 구독의 결제가 가까울 때 남은 달력 일수. 월간은 매달 알리면 피로해 알리지 않는다 */
  findAnnualRenewalDaysLeft(access: PremiumAccess, now: Instant, timezone: string): number | null {
    const isRenewingAnnually =
      this.isStoreSubscribed(access) &&
      access.planType === 'annual' &&
      access.willRenew &&
      !this.isTrial(access) &&
      !this.isInBillingGrace(access);
    if (!isRenewingAnnually || access.periodEndsAt == null) {
      return null;
    }
    return findDaysLeftWithin(access.periodEndsAt, {
      now,
      timezone,
      maxDays: PREMIUM_RENEWAL_NOTICE_DAYS,
    });
  },

  /** 자동 갱신 중인데 지금 기간 끝이 지났으면 스토어 갱신 결과를 기다리는 중이다. 경계는 끝나는 시각 자체를 포함한다 */
  isRenewalPending(access: PremiumAccess, now: Instant): boolean {
    return (
      access.willRenew && access.periodEndsAt != null && hasInstantPassed(access.periodEndsAt, now)
    );
  },

  /** 최근에 끝난 마지막 보상 기간의 끝. 다시 프리미엄이면 지난 일이라 null이다 */
  findRecentGrantEndedAt(access: PremiumAccess): Instant | null {
    return access.source == null ? access.grantEndedAt : null;
  },

  /** 끝나는 순간엔 서버 이벤트가 없어 앱이 다시 받아야 한다. 경계는 hasInstantPassed처럼 끝나는 시각 자체를 포함한다 */
  hasEndedSince(
    access: PremiumAccess,
    { lastCheckedAt, now }: { lastCheckedAt: Instant; now: Instant },
  ): boolean {
    return [access.periodEndsAt, access.endsAt].some(
      (endsAt) =>
        endsAt != null && !hasInstantPassed(endsAt, lastCheckedAt) && hasInstantPassed(endsAt, now),
    );
  },

  /** 초대 보상은 지금 구독(체험 포함)이 끝나는 순간부터 이어진다. 구독이 이어질 수 있으면 끝이 정해지지 않아 시작일도 없다 */
  findBankedRewardStartsAt(access: PremiumAccess): Instant | null {
    if (
      !this.hasBankedDays(access) ||
      this.canPeriodExtend(access) ||
      access.periodEndsAt == null
    ) {
      return null;
    }
    return access.periodEndsAt;
  },

  /** 쌓아 둔 보상의 일수와 이어지는 기간. 구독이 이어질 수 있으면 끝(전체 프리미엄의 끝)도 갱신마다 밀려 모른다 */
  findBankedReward(access: PremiumAccess): BankedReward | null {
    if (!this.hasBankedDays(access)) {
      return null;
    }
    return {
      days: access.bankedDays,
      startsAt: this.findBankedRewardStartsAt(access),
      endsAt: this.canPeriodExtend(access) ? null : access.endsAt,
    };
  },

  /** 초대받아 받은 보상이 언제 시작하나. 수락 뒤 다시 받은 내 정보로만 판단한다. 구독·다른 보상 기간 중이면 서버가 쌓아 두고 그 뒤에 잇는다 */
  getInviteRewardStart(
    access: PremiumAccess,
  ): 'now' | 'after-subscription' | 'after-current-reward' {
    return match({ source: access.source, hasBankedDays: this.hasBankedDays(access) })
      .with(
        { source: PREMIUM_SOURCE.STORE, hasBankedDays: true },
        () => 'after-subscription' as const,
      )
      .with(
        { source: PREMIUM_SOURCE.GRANT, hasBankedDays: true },
        () => 'after-current-reward' as const,
      )
      .otherwise(() => 'now' as const);
  },

  /** 스토어 구독(체험 포함) 기간 끝의 결제. 결제가 실패했으면 갱신·종료보다 먼저다. 기간을 모르면 null이다 */
  findBilling(access: PremiumAccess, now: Instant): PremiumBilling | null {
    const billingGraceEndsAt = this.findBillingGraceEndsAt(access);
    if (billingGraceEndsAt != null) {
      return { type: 'unconfirmed', date: billingGraceEndsAt };
    }
    if (access.periodEndsAt == null) {
      return null;
    }
    if (!access.willRenew) {
      return { type: 'ends', date: access.periodEndsAt };
    }
    return this.isRenewalPending(access, now)
      ? { type: 'renewalPending' }
      : { type: 'renews', date: access.periodEndsAt };
  },

  /** 지금 기간 뒤에 무엇이 이어지나. 자동 갱신이 먼저고, 아니면 쌓아 둔 보상, 둘 다 없으면 무료로 돌아가는 날이다 */
  findAfterPeriod(access: PremiumAccess): PremiumAfterPeriod | null {
    if (access.willRenew) {
      return { type: 'renews', bankedDays: access.bankedDays };
    }
    const banked = this.findBankedReward(access);
    if (banked != null) {
      return { type: 'reward', days: banked.days, startsAt: banked.startsAt };
    }
    return access.endsAt == null ? null : { type: 'free', date: access.endsAt };
  },

  /** 한도·사용량을 다시 받아야 하는 변화인지. 요금제 종류와 지난 보상이 끝난 시각은 한도를 바꾸지 않아 견주지 않는다 */
  hasChanged(previous: PremiumAccess, next: PremiumAccess): boolean {
    return (
      previous.source !== next.source ||
      !isSameInstant(previous.endsAt, next.endsAt) ||
      !isSameInstant(previous.periodEndsAt, next.periodEndsAt) ||
      !isSameInstant(previous.billingGraceEndsAt, next.billingGraceEndsAt) ||
      previous.willRenew !== next.willRenew ||
      previous.isTrial !== next.isTrial ||
      previous.bankedDays !== next.bankedDays
    );
  },
};
