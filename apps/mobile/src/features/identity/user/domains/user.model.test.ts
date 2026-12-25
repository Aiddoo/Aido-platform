import { toInstant } from '@src/shared/date/instant';

import { createPremiumAccess } from '../__tests__/premium-access.fixtures';
import { createUser } from '../__tests__/user.fixtures';
import { UserPolicy } from './user.model';

describe('UserPolicy', () => {
  describe('hasCredential', () => {
    it('CREDENTIAL provider가 있으면 true를 반환한다', () => {
      // Given
      const user = createUser({ providers: ['CREDENTIAL'] });

      // When
      const result = UserPolicy.hasCredential(user);

      // Then
      expect(result).toBe(true);
    });

    it('소셜 provider만 있으면 비밀번호가 없으므로 false를 반환한다', () => {
      // Given
      const user = createUser({ providers: ['GOOGLE'] });

      // When
      const result = UserPolicy.hasCredential(user);

      // Then
      expect(result).toBe(false);
    });

    it('providers가 비어 있으면 false를 반환한다', () => {
      // Given
      const user = createUser({ providers: [] });

      // When
      const result = UserPolicy.hasCredential(user);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('isAdmin', () => {
    it.each([
      ['ADMIN', true],
      ['USER', false],
    ] as const)('역할이 %s면 %s를 반환한다', (role, expected) => {
      // Given
      const user = createUser({ role });

      // When
      const result = UserPolicy.isAdmin(user);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isNeverSubscribed', () => {
    it.each([
      ['FREE', true],
      ['ACTIVE', false],
      ['EXPIRED', false],
      ['CANCELLED', false],
    ] as const)(
      '구독 상태가 %s면 한 번도 구독하지 않았는지 %s다',
      (subscriptionStatus, expected) => {
        // Given
        const user = createUser({ subscriptionStatus });

        // When
        const result = UserPolicy.isNeverSubscribed(user);

        // Then
        expect(result).toBe(expected);
      },
    );
  });

  describe('canStartSubscription', () => {
    it.each([
      { title: '무료 계정은 시작할 수 있다', role: 'USER', source: null, expected: true },
      {
        title: '초대 보상 기간인 계정도 이어질 구독을 시작할 수 있다',
        role: 'USER',
        source: 'GRANT',
        expected: true,
      },
      {
        title: '스토어 구독 중이면 다시 권하지 않는다',
        role: 'USER',
        source: 'STORE',
        expected: false,
      },
      { title: '관리자는 구독이 필요 없다', role: 'ADMIN', source: null, expected: false },
    ] as const)('$title', ({ role, source, expected }) => {
      // Given
      const user = createUser({ role, premiumAccess: { ...createUser().premiumAccess, source } });

      // When
      const result = UserPolicy.canStartSubscription(user);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('findMembershipSource', () => {
    it.each([
      {
        title: '관리자는 스토어 구독 중이어도 관리자다',
        role: 'ADMIN',
        access: { source: 'STORE', willRenew: true },
        expected: 'admin',
      },
      {
        title: '초대 보상만 있으면 보상이다',
        role: 'USER',
        access: { source: 'GRANT' },
        expected: 'reward',
      },
      {
        title: '체험 표시가 남았어도 출처가 보상이면 보상이다',
        role: 'USER',
        access: { source: 'GRANT', isTrial: true },
        expected: 'reward',
      },
      {
        title: '스토어 무료 체험 중이면 체험이다',
        role: 'USER',
        access: { source: 'STORE', isTrial: true },
        expected: 'trial',
      },
      {
        title: '체험 뒤 첫 결제가 실패해 유예 중이면 결제다',
        role: 'USER',
        access: {
          source: 'STORE',
          isTrial: true,
          billingGraceEndsAt: toInstant('2028-03-10T04:00:00.000Z'),
        },
        expected: 'paid',
      },
      {
        title: '스토어 구독 중이면 결제다',
        role: 'USER',
        access: { source: 'STORE' },
        expected: 'paid',
      },
      {
        title: '체험 표시가 남았어도 출처가 없으면 프리미엄을 주는 것이 없다',
        role: 'USER',
        access: { source: null, isTrial: true },
        expected: null,
      },
    ] as const)('$title', ({ role, access, expected }) => {
      // Given
      const user = createUser({ role, premiumAccess: createPremiumAccess(access) });

      // When
      const source = UserPolicy.findMembershipSource(user);

      // Then
      expect(source).toBe(expected);
    });

    it('구독 상태만 ACTIVE이고 출처를 아직 모르면 null이다', () => {
      // Given
      const user = createUser({ subscriptionStatus: 'ACTIVE' });

      // When
      const source = UserPolicy.findMembershipSource(user);

      // Then
      expect(source).toBeNull();
    });
  });

  describe('hasEntitlementChanged', () => {
    it('역할이 바뀌면 true를 반환한다', () => {
      // Given
      const previous = createUser();
      const next = createUser({ role: 'ADMIN' });

      // When
      const result = UserPolicy.hasEntitlementChanged(previous, next);

      // Then
      expect(result).toBe(true);
    });

    it('프리미엄 효력이 바뀌면 true를 반환한다', () => {
      // Given
      const previous = createUser();
      const next = createUser({ isPremium: true });

      // When
      const result = UserPolicy.hasEntitlementChanged(previous, next);

      // Then
      expect(result).toBe(true);
    });

    it('아무것도 바뀌지 않으면 false를 반환한다', () => {
      // Given
      const previous = createUser();
      const next = createUser();

      // When
      const result = UserPolicy.hasEntitlementChanged(previous, next);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('isInviteRewardExpected', () => {
    it('가입한 지 7일이 안 됐으면 true를 반환한다', () => {
      // Given
      const user = createUser({ createdAt: toInstant('2026-10-19T00:00:01Z') });
      const now = toInstant('2026-10-26T00:00:00Z');

      // When
      const result = UserPolicy.isInviteRewardExpected(user, now);

      // Then
      expect(result).toBe(true);
    });

    it('가입한 지 정확히 7일이 지났으면 false를 반환한다', () => {
      // Given
      const user = createUser({ createdAt: toInstant('2026-10-19T00:00:00Z') });
      const now = toInstant('2026-10-26T00:00:00Z');

      // When
      const result = UserPolicy.isInviteRewardExpected(user, now);

      // Then
      // 7일 = 7 × 24시간, 기간 안이 아니다
      expect(result).toBe(false);
    });
  });
});
