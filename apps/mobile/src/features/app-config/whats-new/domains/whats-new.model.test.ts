import { toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';

import { RELEASE_1_19_0, RELEASES } from '../constants/releases.constants';
import type { WhatsNewCampaignConfig } from './whats-new-campaign.model';
import type { Release } from './whats-new.model';
import { shouldShowReentry, WhatsNewPolicy } from './whats-new.model';

const createEnabledConfig = (
  overrides: Partial<Extract<WhatsNewCampaignConfig, { enabled: true }>> = {},
): Extract<WhatsNewCampaignConfig, { enabled: true }> => ({
  enabled: true,
  campaignId: RELEASE_1_19_0.campaignId,
  minAppVersion: '1.19.0',
  autoOpen: true,
  ...overrides,
});

describe('WhatsNewPolicy', () => {
  describe('shouldAutoOpen', () => {
    const eligibleContext = {
      config: createEnabledConfig(),
      appVersion: '1.19.0',
      hasSeen: false,
    };

    // 가입 시점은 받지 않는다. 출시 뒤에 가입한 새 계정도 이 조건이면 한 번 본다
    it('켜진 캠페인의 출시를 지원 버전과 같은 앱에서 처음 보면 연다', () => {
      // When
      const result = WhatsNewPolicy.shouldAutoOpen(RELEASE_1_19_0, eligibleContext);

      // Then
      expect(result).toBe(true);
    });

    it.each([
      ['서버 비활성', { config: { enabled: false } as const }],
      ['설정 실패', { config: undefined }],
      [
        '다른 출시의 캠페인',
        { config: createEnabledConfig({ campaignId: 'feature-discovery-2026-08' }) },
      ],
      ['지원 버전보다 낮은 앱', { appVersion: '1.18.9' }],
      ['알 수 없는 앱 버전', { appVersion: null }],
      ['이미 본 캠페인', { hasSeen: true }],
      ['자동 열기 비활성', { config: createEnabledConfig({ autoOpen: false }) }],
    ])('%s이면 열지 않는다', (_label, overrides) => {
      // When
      const result = WhatsNewPolicy.shouldAutoOpen(RELEASE_1_19_0, {
        ...eligibleContext,
        ...overrides,
      });

      // Then
      expect(result).toBe(false);
    });
  });

  describe('getLatest', () => {
    it('목록 순서와 상관없이 가장 최근에 나온 출시를 고른다', () => {
      // Given
      const releases: [Release, ...Release[]] = [
        { ...RELEASES[0], releasedOn: createDateKey('2026-10-01') },
        { ...RELEASES[0], releasedOn: createDateKey('2026-11-01') },
      ];

      // When
      const result = WhatsNewPolicy.getLatest(releases);

      // Then
      expect(result.releasedOn).toBe('2026-11-01');
    });
  });

  describe('findByCampaign', () => {
    it.each([
      ['앱이 모르는', 'feature-discovery-2026-08'],
      ['지운 지난 출시(친구 초대)가 쓰던', 'feature-discovery-2026-11'],
      ['목록에만 남긴 지난 출시(1.15.0)가 쓰던', 'feature-discovery-2026-12'],
      ['목록에만 남긴 지난 출시(1.16.0)가 쓰던', 'feature-discovery-1.16.0'],
      ['목록에만 남긴 지난 출시(1.17.0)가 쓰던', 'feature-discovery-1.17.0'],
      ['소개는 남기고 자동 열기를 끝낸 지난 출시(1.18.0)가 쓰던', 'feature-discovery-1.18.0'],
    ])('%s 캠페인이면 찾지 못해 자동으로 열지 않는다', (_label, campaignId) => {
      // When
      const result = WhatsNewPolicy.findByCampaign(RELEASES, campaignId);

      // Then
      expect(result).toBeNull();
    });
  });
});

describe('shouldShowReentry', () => {
  const openedAt = toInstant('2026-11-01T00:00:00.000Z');

  it.each([
    ['2026-11-01T00:00:00.000Z', true],
    ['2026-11-14T23:59:59.000Z', true],
    ['2026-11-15T00:00:00.000Z', false],
    ['2026-10-31T23:59:59.000Z', true],
  ])('%s에는 %s다', (now, expected) => {
    // When
    const result = shouldShowReentry(openedAt, toInstant(now));

    // Then
    expect(result).toBe(expected);
  });

  it('처음 본 기록이 없으면 보이지 않는다', () => {
    // When
    const result = shouldShowReentry(null, openedAt);

    // Then
    expect(result).toBe(false);
  });
});
