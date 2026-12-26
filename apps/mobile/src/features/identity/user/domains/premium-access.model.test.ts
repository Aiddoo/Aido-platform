import { toInstant } from '@src/shared/date/instant';

import { createPremiumAccess, PREMIUM_ME_EXAMPLES } from '../__tests__/premium-access.fixtures';
import { createCurrentUserDto } from '../__tests__/user.fixtures';
import { toUser } from '../apis/user.mapper';
import { PremiumAccessPolicy } from './premium-access.model';

const SEOUL = 'Asia/Seoul';
const LOS_ANGELES = 'America/Los_Angeles';
// 2028년 3월 1일 12:00 KST
const RECEIPT_NOW = toInstant('2028-03-01T03:00:00Z');

describe('PremiumAccessPolicy', () => {
  describe('isStoreSubscribed', () => {
    it.each([
      ['STORE', true],
      ['GRANT', false],
      [null, false],
    ] as const)('출처가 %s면 %s를 반환한다', (source, expected) => {
      // Given
      // 보상 프리미엄만 쓰는 중(GRANT)이거나 프리미엄이 없으면 구독을 권할 수 있다
      const access = createPremiumAccess({ source });

      // When
      const result = PremiumAccessPolicy.isStoreSubscribed(access);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isGrantOnly', () => {
    it.each([
      ['GRANT', true],
      ['STORE', false],
      [null, false],
    ] as const)('출처가 %s면 %s를 반환한다', (source, expected) => {
      // Given
      const access = createPremiumAccess({ source });

      // When
      const result = PremiumAccessPolicy.isGrantOnly(access);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('hasBankedDays', () => {
    it.each([
      [0, false],
      [7, true],
    ])('쌓인 보상이 %i일이면 %s를 반환한다', (bankedDays, expected) => {
      // Given
      const access = createPremiumAccess({ source: 'STORE', bankedDays });

      // When
      const result = PremiumAccessPolicy.hasBankedDays(access);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('findDaysLeft', () => {
    it('끝나는 시각이 없으면 null을 반환한다', () => {
      // Given
      const access = createPremiumAccess({ endsAt: null });

      // When
      const result = PremiumAccessPolicy.findDaysLeft(
        access,
        toInstant('2026-10-25T00:00:00Z'),
        SEOUL,
      );

      // Then
      expect(result).toBeNull();
    });

    it('끝나는 시각이 있으면 달력 일수를 반환한다', () => {
      // Given
      const access = createPremiumAccess();

      // When
      const result = PremiumAccessPolicy.findDaysLeft(
        access,
        toInstant('2026-10-25T03:00:00Z'),
        SEOUL,
      );

      // Then
      // 11월 1일 - 10월 25일 = 7일
      expect(result).toBe(7);
    });

    it.each([
      // 2028-02-29T15:00Z = 3월 1일 00:00 KST = 2월 29일 07:00 PST
      [SEOUL, '2028-02-29T14:00:00Z', 1],
      [LOS_ANGELES, '2028-02-29T14:00:00Z', 0],
    ] as const)(
      '윤년 2월 29일 경계에서 %s 기준 %s에는 남은 일수 %i를 반환한다',
      (timezone, now, expected) => {
        // Given
        const access = createPremiumAccess({
          endsAt: toInstant('2028-02-29T15:00:00Z'),
          periodEndsAt: toInstant('2028-02-29T15:00:00Z'),
        });

        // When
        const result = PremiumAccessPolicy.findDaysLeft(access, toInstant(now), timezone);

        // Then
        expect(result).toBe(expected);
      },
    );
  });

  describe('findExpiringSoonDaysLeft', () => {
    const DAY_BEFORE_END = toInstant('2026-10-31T01:00:00Z');

    it.each([
      ['이틀 남았으면 알리지 않는다', '2026-10-30T01:00:00Z', null],
      ['내일 끝나면 1일이다', '2026-10-31T01:00:00Z', 1],
      ['끝나는 날 아침이면 0일이다', '2026-10-31T23:00:00Z', 0],
      ['끝나기 1ms 전이면 0일이다', '2026-11-01T05:29:59.999Z', 0],
      ['끝나는 시각과 같으면 이미 끝난 것이다', '2026-11-01T05:30:00.000Z', null],
      ['끝나고 1ms 뒤면 이미 끝난 것이다', '2026-11-01T05:30:00.001Z', null],
    ] as const)('자동 갱신 없이 %s', (_case, now, expected) => {
      // Given
      // 11월 1일 14:30 KST에 끝나는 보상 기간
      const access = createPremiumAccess();

      // When
      const daysLeft = PremiumAccessPolicy.findExpiringSoonDaysLeft(access, toInstant(now), SEOUL);

      // Then
      expect(daysLeft).toBe(expected);
    });

    it.each([
      ['끝나는 시각이 없으면', { source: null, endsAt: null, periodEndsAt: null }],
      ['자동 갱신되면', { source: 'STORE', willRenew: true }],
      ['구독을 취소했어도 이어서 받을 보상이 남았으면', { source: 'STORE', bankedDays: 7 }],
      [
        '결제 유예 중이면',
        { source: 'STORE', billingGraceEndsAt: toInstant('2026-11-01T05:30:00Z') },
      ],
    ] as const)('%s 내일 끝나도 알리지 않는다', (_case, overrides) => {
      // Given
      const access = createPremiumAccess(overrides);

      // When
      const daysLeft = PremiumAccessPolicy.findExpiringSoonDaysLeft(access, DAY_BEFORE_END, SEOUL);

      // Then
      expect(daysLeft).toBeNull();
    });
  });

  describe('findAnnualRenewalDaysLeft', () => {
    // 11월 1일 14:30 KST에 결제되는 연간 구독
    const RENEWING_ANNUALLY = { source: 'STORE', willRenew: true, planType: 'annual' } as const;

    it.each([
      ['8일 전이면 알리지 않는다', '2026-10-24T01:00:00Z', null],
      ['7일 전부터 남은 날을 센다', '2026-10-25T01:00:00Z', 7],
      ['결제되는 날 아침이면 0일이다', '2026-10-31T23:00:00Z', 0],
      ['결제되는 시각이면 알리지 않는다', '2026-11-01T05:30:00Z', null],
    ] as const)('자동 갱신되는 연간 구독은 %s', (_case, now, expected) => {
      // Given
      const access = createPremiumAccess(RENEWING_ANNUALLY);

      // When
      const daysLeft = PremiumAccessPolicy.findAnnualRenewalDaysLeft(access, toInstant(now), SEOUL);

      // Then
      expect(daysLeft).toBe(expected);
    });

    it.each([
      ['월간이면', { planType: 'monthly' }],
      ['요금제를 모르면', { planType: null }],
      ['해지했으면', { willRenew: false }],
      ['체험이면', { isTrial: true }],
      ['결제 유예 중이면', { billingGraceEndsAt: toInstant('2026-11-01T05:30:00Z') }],
    ] as const)('%s 하루 전이어도 갱신을 알리지 않는다', (_case, overrides) => {
      // Given
      const access = createPremiumAccess({ ...RENEWING_ANNUALLY, ...overrides });

      // When
      const daysLeft = PremiumAccessPolicy.findAnnualRenewalDaysLeft(
        access,
        toInstant('2026-10-31T01:00:00Z'),
        SEOUL,
      );

      // Then
      expect(daysLeft).toBeNull();
    });
  });

  describe('hasChanged', () => {
    it('표기 시간대만 다르고 같은 순간이면 바뀌지 않은 것이다', () => {
      // Given
      const previous = createPremiumAccess();
      const next = createPremiumAccess({ endsAt: toInstant('2026-11-01T14:30:00+09:00') });

      // When
      const result = PremiumAccessPolicy.hasChanged(previous, next);

      // Then
      expect(result).toBe(false);
    });

    it.each([
      ['출처', { source: null }],
      ['전체 끝', { endsAt: toInstant('2026-11-08T05:30:00Z') }],
      ['지금 기간의 끝', { periodEndsAt: toInstant('2026-11-08T05:30:00Z') }],
      ['결제 유예의 끝', { billingGraceEndsAt: toInstant('2026-11-04T05:30:00Z') }],
      ['자동 갱신', { willRenew: true }],
      ['체험 여부', { isTrial: true }],
      ['이어서 받을 보상', { bankedDays: 7 }],
    ] as const)('%s가 바뀌면 true를 반환한다', (_field, overrides) => {
      // Given
      const previous = createPremiumAccess();
      const next = createPremiumAccess(overrides);

      // When
      const result = PremiumAccessPolicy.hasChanged(previous, next);

      // Then
      expect(result).toBe(true);
    });
  });

  describe('hasEndedSince', () => {
    // 기본 보상 기간은 11월 1일 14:30 KST(05:30Z)에 끝난다
    it.each([
      ['끝나기 1분 전이면 false다', '2026-11-01T05:28:00Z', '2026-11-01T05:29:00Z', false],
      ['끝나는 시각에 닿으면 true다', '2026-11-01T05:29:00Z', '2026-11-01T05:30:00Z', true],
      ['끝나고 1분 뒤 처음 확인하면 true다', '2026-11-01T05:29:00Z', '2026-11-01T05:31:00Z', true],
      [
        '이미 확인한 끝은 다시 알리지 않는다',
        '2026-11-01T05:31:00Z',
        '2026-11-01T05:32:00Z',
        false,
      ],
      [
        '백그라운드에 있는 동안 끝나고 돌아오면 true다',
        '2026-10-31T10:00:00Z',
        '2026-11-02T01:00:00Z',
        true,
      ],
    ] as const)('%s', (_name, lastCheckedAt, now, expected) => {
      // Given
      const access = createPremiumAccess();

      // When
      const result = PremiumAccessPolicy.hasEndedSince(access, {
        lastCheckedAt: toInstant(lastCheckedAt),
        now: toInstant(now),
      });

      // Then
      expect(result).toBe(expected);
    });

    it('쌓아 둔 보상이 남아도 지금 기간이 끝나면 true다', () => {
      // Given
      // 지금 보상은 11월 1일에 끝나고 이어서 받을 7일이 있다
      const access = createPremiumAccess({
        endsAt: toInstant('2026-11-08T05:30:00Z'),
        bankedDays: 7,
      });

      // When
      const result = PremiumAccessPolicy.hasEndedSince(access, {
        lastCheckedAt: toInstant('2026-11-01T05:29:00Z'),
        now: toInstant('2026-11-01T05:31:00Z'),
      });

      // Then
      expect(result).toBe(true);
    });

    it('프리미엄이 아니라 끝나는 시각이 없으면 false다', () => {
      // Given
      const access = createPremiumAccess({ source: null, endsAt: null, periodEndsAt: null });

      // When
      const result = PremiumAccessPolicy.hasEndedSince(access, {
        lastCheckedAt: toInstant('2026-10-01T00:00:00Z'),
        now: toInstant('2026-12-01T00:00:00Z'),
      });

      // Then
      expect(result).toBe(false);
    });

    it('끝났다고 판단하는 순간 남은 기간 안내도 사라져 표시와 경계가 같다', () => {
      // Given
      const access = createPremiumAccess();
      const justBefore = toInstant('2026-11-01T05:29:00Z');
      const atEnd = toInstant('2026-11-01T05:30:00Z');

      // When
      const hasEnded = PremiumAccessPolicy.hasEndedSince(access, {
        lastCheckedAt: justBefore,
        now: atEnd,
      });

      // Then
      expect(hasEnded).toBe(true);
      expect(PremiumAccessPolicy.findExpiringSoonDaysLeft(access, justBefore, SEOUL)).toBe(0);
      expect(PremiumAccessPolicy.findExpiringSoonDaysLeft(access, atEnd, SEOUL)).toBeNull();
    });
  });

  describe('findRecentGrantEndedAt', () => {
    it('보상이 끝나 무료로 돌아왔으면 서버가 준 끝난 시각을 반환한다', () => {
      // Given
      const { premiumAccess } = toUser(PREMIUM_ME_EXAMPLES.endedReward);

      // When
      const result = PremiumAccessPolicy.findRecentGrantEndedAt(premiumAccess);

      // Then
      expect(result).toEqual(toInstant('2028-03-04T04:00:00.000Z'));
    });

    it('다시 프리미엄이면 지난 보상이 끝난 것을 알리지 않는다', () => {
      // Given
      // 끝난 시각이 남아 있어도 지금은 보상 기간이다
      const premiumAccess = createPremiumAccess({
        source: 'GRANT',
        grantEndedAt: toInstant('2028-03-04T04:00:00.000Z'),
      });

      // When
      const result = PremiumAccessPolicy.findRecentGrantEndedAt(premiumAccess);

      // Then
      expect(result).toBeNull();
    });
  });

  describe('isTrial', () => {
    it.each([
      ['스토어 구독이 체험이면 true', 'STORE', true, true],
      ['스토어 구독이 결제 중이면 false', 'STORE', false, false],
      ['보상 기간이면 체험 값이 섞여도 false', 'GRANT', true, false],
    ] as const)('%s를 반환한다', (_case, source, isTrial, expected) => {
      // Given
      const access = createPremiumAccess({ source, isTrial });

      // When
      const result = PremiumAccessPolicy.isTrial(access);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('findTrialEndingSoonDaysLeft', () => {
    // 11월 1일 14:30 KST에 끝나는 체험
    const trial = createPremiumAccess({ source: 'STORE', isTrial: true, willRenew: true });

    it.each([
      ['4일 남았으면 알리지 않는다', '2026-10-28T01:00:00Z', null],
      ['3일 남았으면 3일이다', '2026-10-29T01:00:00Z', 3],
      ['끝나는 날 아침이면 0일이다', '2026-10-31T23:00:00Z', 0],
      ['끝나는 시각이면 이미 끝난 것이다', '2026-11-01T05:30:00.000Z', null],
    ] as const)('자동 갱신과 상관없이 %s', (_case, now, expected) => {
      // When
      const daysLeft = PremiumAccessPolicy.findTrialEndingSoonDaysLeft(
        trial,
        toInstant(now),
        SEOUL,
      );

      // Then
      expect(daysLeft).toBe(expected);
    });

    it('남은 날은 기기 시간대의 달력 날짜로 센다', () => {
      // Given
      // LA로는 10월 28일 22:00, 끝나는 10월 31일 22:30까지 달력 3일
      const now = toInstant('2026-10-29T05:00:00Z');

      // When
      const daysLeft = PremiumAccessPolicy.findTrialEndingSoonDaysLeft(trial, now, LOS_ANGELES);

      // Then
      expect(daysLeft).toBe(3);
    });

    it('체험이 아니면 내일 끝나도 체험 끝을 알리지 않는다', () => {
      // When
      const daysLeft = PremiumAccessPolicy.findTrialEndingSoonDaysLeft(
        createPremiumAccess(),
        toInstant('2026-10-31T01:00:00Z'),
        SEOUL,
      );

      // Then
      expect(daysLeft).toBeNull();
    });
  });

  describe('findBankedRewardStartsAt', () => {
    const PERIOD_ENDS_AT = toInstant('2026-12-09T00:00:00.000Z');

    it('해지한 구독 뒤에 보상이 있으면 구독이 끝나는 순간부터 이어진다', () => {
      // Given
      const access = createPremiumAccess({
        source: 'STORE',
        willRenew: false,
        bankedDays: 14,
        periodEndsAt: PERIOD_ENDS_AT,
      });

      // When
      const startsAt = PremiumAccessPolicy.findBankedRewardStartsAt(access);

      // Then
      expect(startsAt).toBe(PERIOD_ENDS_AT);
    });

    it.each([
      ['자동 갱신 중이면 구독 끝이 정해지지 않아', { willRenew: true, bankedDays: 14 }],
      ['이어서 받을 보상이 없으면', { willRenew: false, bankedDays: 0 }],
    ] as const)('%s 시작일이 없다', (_case, overrides) => {
      // Given
      const access = createPremiumAccess({
        source: 'STORE',
        periodEndsAt: PERIOD_ENDS_AT,
        ...overrides,
      });

      // When
      const startsAt = PremiumAccessPolicy.findBankedRewardStartsAt(access);

      // Then
      expect(startsAt).toBeNull();
    });
  });

  describe('isRenewalPending', () => {
    const PERIOD_ENDS_AT = toInstant('2026-12-09T00:00:00.000Z');

    it('자동 갱신 중인데 기간 끝이 지났으면 갱신 확인을 기다리는 중이다', () => {
      // Given
      const access = createPremiumAccess({ willRenew: true, periodEndsAt: PERIOD_ENDS_AT });

      // When
      const isPending = PremiumAccessPolicy.isRenewalPending(
        access,
        toInstant('2026-12-09T00:00:01.000Z'),
      );

      // Then
      expect(isPending).toBe(true);
    });

    it('끝나는 시각 자체부터 갱신 확인 중으로 본다', () => {
      // Given
      const access = createPremiumAccess({ willRenew: true, periodEndsAt: PERIOD_ENDS_AT });

      // When
      const isPending = PremiumAccessPolicy.isRenewalPending(access, PERIOD_ENDS_AT);

      // Then
      expect(isPending).toBe(true);
    });

    it.each([
      [
        '기간 끝이 아직 오지 않았으면',
        { willRenew: true, periodEndsAt: PERIOD_ENDS_AT },
        '2026-12-08T23:59:59.000Z',
      ],
      [
        '자동 갱신을 껐으면',
        { willRenew: false, periodEndsAt: PERIOD_ENDS_AT },
        '2026-12-09T00:00:01.000Z',
      ],
      ['기간 끝을 모르면', { willRenew: true, periodEndsAt: null }, '2026-12-09T00:00:01.000Z'],
    ] as const)('%s 갱신 확인 중이 아니다', (_case, overrides, now) => {
      // Given
      const access = createPremiumAccess(overrides);

      // When
      const isPending = PremiumAccessPolicy.isRenewalPending(access, toInstant(now));

      // Then
      expect(isPending).toBe(false);
    });
  });

  // 결제 판정은 2028년 3월 1일 12:00 KST 기준이다(billing 영수증 view-model 테스트와 같은 예)
  describe('findBilling', () => {
    const RENEWS_AT = toInstant('2028-03-10T04:00:00.000Z');
    const TRIAL_ENDS_AT = toInstant('2028-03-26T04:00:00.000Z');

    it.each([
      [
        'A. 자동 갱신 중이면 기간 끝에 결제된다',
        PREMIUM_ME_EXAMPLES.buyDuringReward,
        RECEIPT_NOW,
        { type: 'renews', date: RENEWS_AT },
      ],
      [
        '결제 예정 1분 전에는 기간 끝 결제 그대로다',
        PREMIUM_ME_EXAMPLES.buyDuringReward,
        toInstant('2028-03-10T03:59:00Z'),
        { type: 'renews', date: RENEWS_AT },
      ],
      [
        '결제 예정이 지났는데 갱신이 반영되지 않았으면 갱신 확인 중이다',
        PREMIUM_ME_EXAMPLES.buyDuringReward,
        toInstant('2028-03-10T05:00:00Z'),
        { type: 'renewalPending' },
      ],
      [
        'E. 구독을 취소했으면 기간 끝에 끝난다',
        PREMIUM_ME_EXAMPLES.cancelledWithBanked,
        RECEIPT_NOW,
        { type: 'ends', date: RENEWS_AT },
      ],
      [
        'G. 자동 갱신 체험은 체험 끝에 첫 결제가 된다',
        PREMIUM_ME_EXAMPLES.trialDuringReward,
        RECEIPT_NOW,
        { type: 'renews', date: TRIAL_ENDS_AT },
      ],
      [
        '해지한 체험은 체험 끝에 끝난다',
        { ...PREMIUM_ME_EXAMPLES.trialDuringReward, willRenew: false },
        RECEIPT_NOW,
        { type: 'ends', date: TRIAL_ENDS_AT },
      ],
      [
        '체험 끝이 지났는데 결제가 반영되지 않았으면 갱신 확인 중이다',
        PREMIUM_ME_EXAMPLES.trialDuringReward,
        toInstant('2028-03-26T05:00:00Z'),
        { type: 'renewalPending' },
      ],
      [
        'H. 결제가 실패해 유예 중이면 갱신·종료보다 결제 확인이 먼저다',
        PREMIUM_ME_EXAMPLES.billingGrace,
        RECEIPT_NOW,
        { type: 'unconfirmed', date: toInstant('2028-03-20T04:00:00.000Z') },
      ],
      ['기간을 모르면 결제 행이 없다', createCurrentUserDto(), RECEIPT_NOW, null],
    ] as const)('%s', (_case, me, now, expected) => {
      // When
      const billing = PremiumAccessPolicy.findBilling(toUser(me).premiumAccess, now);

      // Then
      expect(billing).toEqual(expected);
    });
  });

  describe('findAfterPeriod', () => {
    it.each([
      [
        'A. 보상 중에 구독했으면 자동 갱신되고 쌓아 둔 5일은 구독 뒤로 밀린다',
        PREMIUM_ME_EXAMPLES.buyDuringReward,
        { type: 'renews', bankedDays: 5 },
      ],
      [
        'C. 자동 갱신 구독 중에 보상을 받았으면 7일이 구독 뒤로 밀린다',
        PREMIUM_ME_EXAMPLES.rewardDuringRenewingSubscription,
        { type: 'renews', bankedDays: 7 },
      ],
      [
        'F. 쌓아 둔 보상이 시작된 뒤 다시 구독했으면 5일이 구독 뒤로 밀린다',
        PREMIUM_ME_EXAMPLES.resubscribedAfterBankedStarted,
        { type: 'renews', bankedDays: 5 },
      ],
      [
        'G. 자동 갱신 체험이면 체험 뒤 결제된다',
        PREMIUM_ME_EXAMPLES.trialDuringReward,
        { type: 'renews', bankedDays: 5 },
      ],
      [
        'E. 구독을 취소했고 보상이 쌓여 있으면 구독이 끝나는 날부터 7일이 이어진다',
        PREMIUM_ME_EXAMPLES.cancelledWithBanked,
        { type: 'reward', days: 7, startsAt: toInstant('2028-03-10T04:00:00.000Z') },
      ],
      [
        '취소했고 쌓아 둔 보상이 없으면 무료로 돌아간다',
        createCurrentUserDto({
          subscriptionStatus: 'ACTIVE',
          premiumSource: 'STORE',
          premiumPeriodEndsAt: '2028-03-10T04:00:00.000Z',
          premiumEndsAt: '2028-03-10T04:00:00.000Z',
          willRenew: false,
          bankedPremiumDays: 0,
          premiumGrantEndedAt: null,
        }),
        { type: 'free', date: toInstant('2028-03-10T04:00:00.000Z') },
      ],
      [
        '해지한 체험에 쌓아 둔 보상이 없으면 체험 끝에 무료로 돌아간다',
        {
          ...PREMIUM_ME_EXAMPLES.trialDuringReward,
          willRenew: false,
          bankedPremiumDays: 0,
          premiumEndsAt: '2028-03-26T04:00:00.000Z',
        },
        { type: 'free', date: toInstant('2028-03-26T04:00:00.000Z') },
      ],
      [
        '구독을 취소했고 보상이 있는데 기간 끝을 모르면 보상은 구독 뒤에 이어진다(시작일 없음)',
        createCurrentUserDto({
          subscriptionStatus: 'ACTIVE',
          premiumSource: 'STORE',
          premiumPeriodEndsAt: null,
          premiumEndsAt: '2028-03-17T04:00:00.000Z',
          willRenew: false,
          bankedPremiumDays: 7,
          premiumGrantEndedAt: null,
        }),
        { type: 'reward', days: 7, startsAt: null },
      ],
      [
        '체험을 해지했고 보상이 쌓여 있으면 체험이 끝나는 날부터 보상이 이어진다',
        { ...PREMIUM_ME_EXAMPLES.trialDuringReward, willRenew: false },
        { type: 'reward', days: 5, startsAt: toInstant('2028-03-26T04:00:00.000Z') },
      ],
      ['끝을 모르면 없다', createCurrentUserDto(), null],
    ] as const)('%s', (_case, me, expected) => {
      // When
      const afterPeriod = PremiumAccessPolicy.findAfterPeriod(toUser(me).premiumAccess);

      // Then
      expect(afterPeriod).toEqual(expected);
    });
  });

  describe('findBankedReward', () => {
    it.each([
      [
        'A. 자동 갱신 중이면 시작·끝이 밀려 일수만 안다',
        PREMIUM_ME_EXAMPLES.buyDuringReward,
        { days: 5, startsAt: null, endsAt: null },
      ],
      [
        'E. 구독을 취소했으면 구독 끝부터 전체 끝까지 이어진다',
        PREMIUM_ME_EXAMPLES.cancelledWithBanked,
        {
          days: 7,
          startsAt: toInstant('2028-03-10T04:00:00.000Z'),
          endsAt: toInstant('2028-03-17T04:00:00.000Z'),
        },
      ],
      [
        '자동 갱신이 꺼졌는데 기간 끝을 모르면 시작일 없이 전체 끝까지다',
        createCurrentUserDto({
          subscriptionStatus: 'ACTIVE',
          premiumSource: 'STORE',
          premiumPeriodEndsAt: null,
          premiumEndsAt: '2028-03-17T04:00:00.000Z',
          willRenew: false,
          bankedPremiumDays: 7,
          premiumGrantEndedAt: null,
        }),
        { days: 7, startsAt: null, endsAt: toInstant('2028-03-17T04:00:00.000Z') },
      ],
      ['쌓아 둔 보상이 없으면 없다', PREMIUM_ME_EXAMPLES.newRewardAfterEnded, null],
    ] as const)('%s', (_case, me, expected) => {
      // When
      const banked = PremiumAccessPolicy.findBankedReward(toUser(me).premiumAccess);

      // Then
      expect(banked).toEqual(expected);
    });
  });

  describe('getInviteRewardStart', () => {
    it.each([
      ['무료였다가 보상을 받았으면 바로', PREMIUM_ME_EXAMPLES.newRewardAfterEnded, 'now'],
      [
        '자동 갱신 구독 중이면 구독이 끝난 뒤로',
        PREMIUM_ME_EXAMPLES.rewardDuringRenewingSubscription,
        'after-subscription',
      ],
      [
        '취소한 구독이 남아 있어도 구독이 끝난 뒤로',
        PREMIUM_ME_EXAMPLES.cancelledWithBanked,
        'after-subscription',
      ],
      [
        '다른 보상 기간 중이면 그 보상 뒤로',
        PREMIUM_ME_EXAMPLES.rewardDuringReward,
        'after-current-reward',
      ],
    ] as const)('%s 시작한다', (_case, me, expected) => {
      // Given
      // 수락 뒤 다시 불러온 내 정보(서버 /me 그대로)
      const { premiumAccess } = toUser(me);

      // When
      const result = PremiumAccessPolicy.getInviteRewardStart(premiumAccess);

      // Then
      expect(result).toBe(expected);
    });
  });
});
