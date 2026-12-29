import { fromEpochMs } from '@src/shared/date/instant';
import {
  createAnalyticsStub,
  createAppLoggerStub,
  createMemorySyncStorage,
} from '@src/testing/core';

import {
  createFeatureAttributionStore,
  FEATURE_ATTRIBUTION_TTL_MS,
  trackAttributedFeatureSuccess,
} from '../feature-attribution';

describe('FeatureAttributionStore', () => {
  const now = new Date('2026-08-10T00:00:00.000Z').getTime();

  it('계정·기능별 CTA를 7일 동안 저장하고 일치하는 성공에서 한 번만 소비한다', () => {
    // Given
    const storage = createMemorySyncStorage();
    const attribution = createFeatureAttributionStore(storage, () => fromEpochMs(now));

    // When
    attribution.record({
      accountId: 'account-a',
      campaignId: 'feature-discovery-2026-08',
      feature: 'ai_suggestion',
    });
    const stored = storage.get('aido_feature_attribution_v1:account-a:ai_suggestion');
    const first = attribution.consume({ accountId: 'account-a', feature: 'ai_suggestion' });
    const second = attribution.consume({ accountId: 'account-a', feature: 'ai_suggestion' });

    // Then
    expect(first).toEqual({
      campaignId: 'feature-discovery-2026-08',
      feature: 'ai_suggestion',
    });
    expect(second).toBeNull();
    expect(stored).toBe(
      JSON.stringify({
        campaignId: 'feature-discovery-2026-08',
        feature: 'ai_suggestion',
        expiresAt: now + FEATURE_ATTRIBUTION_TTL_MS,
      }),
    );
  });

  it('귀속 저장소 읽기 실패가 실제 기능 성공 후 UX를 중단시키지 않는다', () => {
    // Given
    const analytics = createAnalyticsStub();
    const attribution = {
      consume: () => {
        throw new Error('storage unavailable');
      },
    };

    // When
    const emit = () =>
      trackAttributedFeatureSuccess(
        { analytics, attribution, logger: createAppLoggerStub() },
        {
          accountId: 'account-1',
          feature: 'todo_creation',
        },
      );

    // Then
    expect(emit).not.toThrow();
    expect(analytics.events).toHaveLength(0);
  });

  it('분석 전송 실패도 실제 기능 성공 콜백 밖으로 전파하지 않는다', () => {
    // Given
    const analytics = createAnalyticsStub();
    analytics.trackEvent = () => {
      throw new Error('analytics unavailable');
    };
    const attribution = {
      consume: () => ({
        campaignId: 'feature-discovery-2026-08',
        feature: 'todo_reorder' as const,
      }),
    };

    // When
    const emit = () =>
      trackAttributedFeatureSuccess(
        { analytics, attribution, logger: createAppLoggerStub() },
        {
          accountId: 'account-1',
          feature: 'todo_reorder',
        },
      );

    // Then
    expect(emit).not.toThrow();
  });

  it('다른 계정이나 다른 기능의 실제 행동은 attribution을 소비하지 않는다', () => {
    // Given
    const storage = createMemorySyncStorage();
    const attribution = createFeatureAttributionStore(storage, () => fromEpochMs(now));
    attribution.record({
      accountId: 'account-a',
      campaignId: 'feature-discovery-2026-08',
      feature: 'todo_reorder',
    });

    // When
    const otherAccount = attribution.consume({ accountId: 'account-b', feature: 'todo_reorder' });
    const otherFeature = attribution.consume({
      accountId: 'account-a',
      feature: 'category_reorder',
    });
    const matched = attribution.consume({ accountId: 'account-a', feature: 'todo_reorder' });

    // Then
    expect(otherAccount).toBeNull();
    expect(otherFeature).toBeNull();
    expect(matched).not.toBeNull();
  });

  it('7일이 지난 attribution은 성공으로 집계하지 않고 제거한다', () => {
    // Given
    const storage = createMemorySyncStorage();
    let currentTime = now;
    const attribution = createFeatureAttributionStore(storage, () => fromEpochMs(currentTime));
    attribution.record({
      accountId: 'account-a',
      campaignId: 'feature-discovery-2026-08',
      feature: 'friend_search',
    });

    // When
    currentTime = now + FEATURE_ATTRIBUTION_TTL_MS + 1;
    const result = attribution.consume({ accountId: 'account-a', feature: 'friend_search' });

    // Then
    expect(result).toBeNull();
    expect(storage.get('aido_feature_attribution_v1:account-a:friend_search')).toBeUndefined();
  });

  it.each([
    { label: '손상된 JSON', raw: '{broken' },
    {
      label: '알 수 없는 기능',
      raw: JSON.stringify({
        campaignId: 'feature-discovery-2026-08',
        feature: 'raw-user-query',
        expiresAt: now + FEATURE_ATTRIBUTION_TTL_MS,
      }),
    },
  ])('$label 저장값은 집계에서 빼고 지운다', ({ raw }) => {
    // Given
    const storage = createMemorySyncStorage();
    const key = 'aido_feature_attribution_v1:account-a:ai_suggestion';
    storage.set(key, raw);
    const attribution = createFeatureAttributionStore(storage, () => fromEpochMs(now));

    // When
    const result = attribution.consume({ accountId: 'account-a', feature: 'ai_suggestion' });

    // Then
    expect(result).toBeNull();
    expect(storage.get(key)).toBeUndefined();
  });

  it('실제 성공에서는 계정 ID 없이 캠페인과 기능만 한 번 전송한다', () => {
    // Given
    const storage = createMemorySyncStorage();
    const attribution = createFeatureAttributionStore(storage, () => fromEpochMs(now));
    const analytics = createAnalyticsStub();
    attribution.record({
      accountId: 'raw-account-id',
      campaignId: 'feature-discovery-2026-08',
      feature: 'category_reorder',
    });

    // When
    trackAttributedFeatureSuccess(
      { analytics, attribution, logger: createAppLoggerStub() },
      {
        accountId: 'raw-account-id',
        feature: 'category_reorder',
      },
    );
    trackAttributedFeatureSuccess(
      { analytics, attribution, logger: createAppLoggerStub() },
      {
        accountId: 'raw-account-id',
        feature: 'category_reorder',
      },
    );

    // Then
    expect(analytics.events).toHaveLength(1);
    expect(analytics.events).toContainEqual([
      'feature_action_success',
      {
        campaign_id: 'feature-discovery-2026-08',
        feature: 'category_reorder',
      },
    ]);
    expect(JSON.stringify(analytics.events)).not.toContain('raw-account-id');
  });
});
