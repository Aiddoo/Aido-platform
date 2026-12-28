import { toInstant } from '@src/shared/date/instant';

import { createFeatureQuota, DAILY_RESETS_AT } from '../__tests__/entitlement.fixtures';
import { FeatureQuotaPolicy } from './feature-quota.model';

const RESETS_AT = toInstant(DAILY_RESETS_AT);
const BEFORE_RESET = toInstant('2026-11-05T14:30:00.000Z');
const AFTER_RESET = toInstant('2026-11-05T15:00:05.000Z');

function createUsedUpNudgeQuota() {
  return createFeatureQuota('NUDGE', { used: 99, remaining: 0, resetsAt: RESETS_AT });
}

describe('FeatureQuotaPolicy', () => {
  describe('findUpcomingResetAt', () => {
    it.each([
      ['초기화 전이면 초기화 순간', BEFORE_RESET, RESETS_AT],
      ['초기화가 지났으면 없음', AFTER_RESET, null],
    ])('%s을 반환한다', (_case, now, expected) => {
      // Given
      const quota = createUsedUpNudgeQuota();

      // When
      const resetsAt = FeatureQuotaPolicy.findUpcomingResetAt(quota, now);

      // Then
      expect(resetsAt).toBe(expected);
    });
  });

  describe('getAccessDecision', () => {
    it.each([
      ['초기화 전에 다 썼으면 한도에 닿는다', BEFORE_RESET, 'limit-reached'],
      ['초기화가 지난 스냅샷의 남은 0은 믿지 않고 서버에 맡긴다', AFTER_RESET, 'allow'],
    ] as const)('%s', (_case, now, expected) => {
      // Given
      const quota = createUsedUpNudgeQuota();

      // When
      const decision = FeatureQuotaPolicy.getAccessDecision(quota, now);

      // Then
      expect(decision).toBe(expected);
    });

    it('등급이 닫은 기능은 초기화 시각이 지나도 잠겨 있다', () => {
      // Given
      const quota = { ...createUsedUpNudgeQuota(), allowed: false };

      // When
      const decision = FeatureQuotaPolicy.getAccessDecision(quota, AFTER_RESET);

      // Then
      expect(decision).toBe('locked');
    });
  });

  describe('findUsage', () => {
    it.each([
      ['아직 안 썼으면 0이다', 0, { used: 0, limit: 3 }],
      ['한도까지 쓰면 한도다', 3, { used: 3, limit: 3 }],
      ['한도보다 많이 센 기록은 한도로 줄인다', 4, { used: 3, limit: 3 }],
    ])('%s', (_case, used, expected) => {
      // Given
      const quota = { ...createUsedUpNudgeQuota(), used };

      // When
      const usage = FeatureQuotaPolicy.findUsage(quota, BEFORE_RESET);

      // Then
      expect(usage).toEqual(expected);
    });

    it.each([
      ['초기화가 지난 스냅샷', {}, AFTER_RESET],
      ['한도가 없는 기능', { limit: null }, BEFORE_RESET],
      ['세지 않는 기능', { used: null }, BEFORE_RESET],
    ])('%s은 사용량을 말하지 않는다', (_case, overrides, now) => {
      // Given
      const quota = { ...createUsedUpNudgeQuota(), ...overrides };

      // When
      const usage = FeatureQuotaPolicy.findUsage(quota, now);

      // Then
      expect(usage).toBeNull();
    });
  });

  describe('getStatus', () => {
    it('초기화가 지난 스냅샷은 다 쓴 상태로 보이지 않는다', () => {
      // Given
      const quota = createUsedUpNudgeQuota();

      // When
      const status = FeatureQuotaPolicy.getStatus(quota, AFTER_RESET);

      // Then
      expect(status).toEqual({ type: 'untracked' });
    });

    it('초기화 전에 다 썼으면 그 기간의 소진이다', () => {
      // Given
      const quota = createUsedUpNudgeQuota();

      // When
      const status = FeatureQuotaPolicy.getStatus(quota, BEFORE_RESET);

      // Then
      expect(status).toEqual({ type: 'used-up', period: 'day' });
    });
  });
});
