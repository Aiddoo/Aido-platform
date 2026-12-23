import { RELEASE_1_19_0 } from '@src/features/app-config/whats-new/constants/releases.constants';
import { createCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import {
  createPushOnboardingGuardStore,
  type PushOnboardingGuardState,
} from '@src/features/notification/stores/push-onboarding-guard.store';
import { toInstant } from '@src/shared/date/instant';
import { createJsonFetcherStub, createTestDi, createTestQueryClient } from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, waitFor } from '@testing-library/react-native';

import { useIsTitleScheduleHintShown } from './use-is-title-schedule-hint-shown';

const USER_ID = 'user-1';
const CAMPAIGN_ID = RELEASE_1_19_0.campaignId;
const CAMPAIGN_CONFIG = {
  enabled: true,
  campaignId: CAMPAIGN_ID,
  minAppVersion: '1.15.0',
  launchedAt: '2026-11-10T00:00:00.000Z',
  autoOpen: true,
};
const SEEN_CAMPAIGN_KEY = `aido_feature_discovery_seen_v1:${USER_ID}:${CAMPAIGN_ID}`;
const BLANK_COMPOSER = { isVoiceHintShown: false, isPrefilled: false };

interface RenderHintOptions {
  initialProps?: typeof BLANK_COMPOSER;
  guard?: PushOnboardingGuardState;
  hasSeenCampaign?: boolean;
  hasSeenHint?: boolean;
}

async function renderHint({
  initialProps = BLANK_COMPOSER,
  guard = 'closed',
  hasSeenCampaign = true,
  hasSeenHint = false,
}: RenderHintOptions = {}) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    USER_QUERY_KEYS.me(),
    createUser({ id: USER_ID, createdAt: toInstant('2026-11-06T00:00:00.000Z') }),
  );
  const jsonFetcher = createJsonFetcherStub();
  jsonFetcher.get.mockResolvedValue(CAMPAIGN_CONFIG);
  const { syncStorage } = createCoachmarkStorage(
    hasSeenHint ? [{ accountId: USER_ID, kind: 'todo-title-schedule' }] : [],
  );
  if (hasSeenCampaign) {
    syncStorage.set(SEEN_CAMPAIGN_KEY, '2026-11-10T09:00:00.000Z');
  }
  const pushOnboardingGuardStore = createPushOnboardingGuardStore();
  pushOnboardingGuardStore.markRendered(guard);

  const hook = await renderScreenHook(useIsTitleScheduleHintShown, {
    initialProps,
    di: createTestDi({
      ports: { jsonFetcher, syncStorage, queryClient },
      seeds: {
        authSessionStore: createAuthSessionStoreStub('authenticated'),
        pushOnboardingGuardStore,
      },
    }),
  });
  await waitFor(() => expect(jsonFetcher.get).toHaveBeenCalled());

  return { ...hook, syncStorage, pushOnboardingGuardStore };
}

describe('useIsTitleScheduleHintShown — 작성 창 안내의 차례', () => {
  it('앞선 자동 화면이 끝났고 제목이 빈 작성 창이면 띄운다', async () => {
    // When
    const { result } = await renderHint();

    // Then
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('이미 본 계정에는 다시 띄우지 않는다', async () => {
    // When
    const { result } = await renderHint({ hasSeenHint: true });

    // Then
    expect(result.current).toBe(false);
  });

  it('말하기 안내가 보이는 창에서는 띄우지 않고, 그 안내가 닫혀도 이번 창에서는 띄우지 않는다', async () => {
    // Given
    const { result, rerender } = await renderHint({
      initialProps: { isVoiceHintShown: true, isPrefilled: false },
    });
    expect(result.current).toBe(false);

    // When
    await rerender(BLANK_COMPOSER);

    // Then
    expect(result.current).toBe(false);
  });

  it('말하기 안내가 늦게 보인 창에서도 그 뒤로는 띄우지 않는다', async () => {
    // Given
    const { result, rerender } = await renderHint();
    await waitFor(() => expect(result.current).toBe(true));

    // When
    await rerender({ isVoiceHintShown: true, isPrefilled: false });
    await rerender(BLANK_COMPOSER);

    // Then
    expect(result.current).toBe(false);
  });

  it('제목을 채워 열었거나 바로 말하기로 연 창에서는 띄우지 않는다', async () => {
    // When
    const { result } = await renderHint({
      initialProps: { isVoiceHintShown: false, isPrefilled: true },
    });

    // Then
    expect(result.current).toBe(false);
  });

  it('알림 화면을 열지 아직 정하지 못했으면 기다리고, 정해지면 띄운다', async () => {
    // Given
    const { result, pushOnboardingGuardStore } = await renderHint({ guard: 'pending' });
    expect(result.current).toBe(false);

    // When
    await act(async () => pushOnboardingGuardStore.markRendered('closed'));

    // Then
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('새로운 기능 화면이 자동으로 열릴 차례면 기다리고, 그 화면을 본 기록이 남으면 띄운다', async () => {
    // Given
    const { result, syncStorage } = await renderHint({ hasSeenCampaign: false });
    await act(async () => {});
    expect(result.current).toBe(false);

    // When
    await act(async () => syncStorage.set(SEEN_CAMPAIGN_KEY, '2026-11-11T09:00:00.000Z'));

    // Then
    await waitFor(() => expect(result.current).toBe(true));
  });
});
