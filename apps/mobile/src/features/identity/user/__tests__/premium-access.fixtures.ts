import { toInstant } from '@src/shared/date/instant';
import { defineFixture } from '@src/testing/fixture';

import { premiumAccessSchema } from '../domains/premium-access.model';
export const createPremiumAccess = defineFixture(premiumAccessSchema, {
  source: 'GRANT',
  // 11월 1일 14:30 KST
  endsAt: '2026-11-01T05:30:00Z',
  periodEndsAt: '2026-11-01T05:30:00Z',
  billingGraceEndsAt: null,
  willRenew: false,
  isTrial: false,
  bankedDays: 0,
  grantEndedAt: null,
  planType: null,
});

export const PREMIUM_ACCESS_EXAMPLES = {
  free: createPremiumAccess({ source: null, endsAt: null, periodEndsAt: null }),
  buyDuringReward: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-03-10T04:00:00.000Z'),
    endsAt: toInstant('2028-03-15T07:00:00.000Z'),
    willRenew: true,
    bankedDays: 5,
  }),
  rewardDuringReward: createPremiumAccess({
    source: 'GRANT',
    periodEndsAt: toInstant('2028-03-04T04:00:00.000Z'),
    endsAt: toInstant('2028-03-11T04:00:00.000Z'),
    bankedDays: 7,
  }),
  rewardDuringRenewingSubscription: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-03-10T04:00:00.000Z'),
    endsAt: toInstant('2028-03-17T07:00:00.000Z'),
    willRenew: true,
    bankedDays: 7,
  }),
  endedReward: createPremiumAccess({
    source: null,
    periodEndsAt: null,
    endsAt: null,
    grantEndedAt: toInstant('2028-03-04T04:00:00.000Z'),
  }),
  newRewardAfterEnded: createPremiumAccess({
    source: 'GRANT',
    periodEndsAt: toInstant('2028-03-12T04:00:00.000Z'),
    endsAt: toInstant('2028-03-12T04:00:00.000Z'),
  }),
  cancelledWithBanked: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-03-10T04:00:00.000Z'),
    endsAt: toInstant('2028-03-17T04:00:00.000Z'),
    bankedDays: 7,
  }),
  bankedRewardStarted: createPremiumAccess({
    source: 'GRANT',
    periodEndsAt: toInstant('2028-03-17T04:00:00.000Z'),
    endsAt: toInstant('2028-03-17T04:00:00.000Z'),
  }),
  resubscribedAfterBankedStarted: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-04-12T04:00:00.000Z'),
    endsAt: toInstant('2028-04-17T07:00:00.000Z'),
    willRenew: true,
    bankedDays: 5,
  }),
  trialDuringReward: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-03-26T04:00:00.000Z'),
    endsAt: toInstant('2028-03-31T07:00:00.000Z'),
    willRenew: true,
    bankedDays: 5,
    isTrial: true,
  }),
  billingGrace: createPremiumAccess({
    source: 'STORE',
    periodEndsAt: toInstant('2028-03-20T04:00:00.000Z'),
    endsAt: toInstant('2028-03-20T04:00:00.000Z'),
    billingGraceEndsAt: toInstant('2028-03-20T04:00:00.000Z'),
    planType: 'monthly',
  }),
} as const;
