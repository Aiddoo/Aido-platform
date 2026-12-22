import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { toInstant } from '@src/shared/date/instant';
import {
  createJsonFetcherStub,
  createMemoryObservableSyncStorage,
  createTestDi,
  createTestQueryClient,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, waitFor } from '@testing-library/react-native';

import { RELEASE_1_19_0 } from '../constants/releases.constants';
import { useUnseenCampaignReleaseId } from './use-unseen-campaign-release-id';

const USER_ID = 'user-1';

function seenKey(campaignId: string) {
  return `aido_feature_discovery_seen_v1:${USER_ID}:${campaignId}`;
}

interface RenderOptions {
  campaignId?: string;
  seenCampaignIds?: readonly string[];
}

async function renderUnseenReleaseId({
  campaignId = RELEASE_1_19_0.campaignId,
  seenCampaignIds = [],
}: RenderOptions = {}) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    USER_QUERY_KEYS.me(),
    createUser({ id: USER_ID, createdAt: toInstant('2026-11-06T00:00:00.000Z') }),
  );
  const jsonFetcher = createJsonFetcherStub();
  jsonFetcher.get.mockResolvedValue({
    enabled: true,
    campaignId,
    minAppVersion: '1.15.0',
    launchedAt: '2026-11-10T00:00:00.000Z',
    autoOpen: true,
  });
  const syncStorage = createMemoryObservableSyncStorage();
  for (const seenCampaignId of seenCampaignIds) {
    syncStorage.set(seenKey(seenCampaignId), '2026-11-10T09:00:00.000Z');
  }

  const hook = await renderScreenHook(() => useUnseenCampaignReleaseId(), {
    di: createTestDi({
      ports: { jsonFetcher, syncStorage, queryClient },
      seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
    }),
  });
  await waitFor(() => expect(jsonFetcher.get).toHaveBeenCalled());
  await act(async () => {});

  return { ...hook, syncStorage };
}

describe('useUnseenCampaignReleaseId — 메뉴 점과 새 기능 표시가 가리키는 출시', () => {
  it('서버가 1.19.0 캠페인을 켰고 아직 보지 않았으면 1.19.0을 가리킨다', async () => {
    // When
    const { result } = await renderUnseenReleaseId();

    // Then
    await waitFor(() => expect(result.current).toBe('1.19.0'));
  });

  it('지난 캠페인(1.18.0·1.17.0)만 본 계정에도 1.19.0을 가리킨다', async () => {
    // When
    const { result } = await renderUnseenReleaseId({
      seenCampaignIds: ['feature-discovery-1.18.0', 'feature-discovery-1.17.0'],
    });

    // Then
    await waitFor(() => expect(result.current).toBe('1.19.0'));
  });

  it('1.19.0 소개를 보면 가리키던 표시를 지운다', async () => {
    // Given
    const { result, syncStorage } = await renderUnseenReleaseId();
    await waitFor(() => expect(result.current).toBe('1.19.0'));

    // When
    await act(async () =>
      syncStorage.set(seenKey(RELEASE_1_19_0.campaignId), '2026-11-11T09:00:00.000Z'),
    );

    // Then
    expect(result.current).toBeNull();
  });

  it.each(['feature-discovery-1.18.0', 'feature-discovery-1.17.0'])(
    '서버가 아직 지난 캠페인(%s)을 가리키면 아무 출시도 가리키지 않는다',
    async (campaignId) => {
      // When
      const { result } = await renderUnseenReleaseId({ campaignId });

      // Then
      expect(result.current).toBeNull();
    },
  );
});
