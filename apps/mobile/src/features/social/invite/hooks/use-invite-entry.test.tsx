import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { createAnalyticsStub, createHttpClientStub, createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { waitFor } from '@testing-library/react-native';

import { useInviteEntry } from './use-invite-entry';

async function renderInviteEntry(isEnabled: boolean) {
  const publicHttpClient = createHttpClientStub();
  publicHttpClient.get.mockResolvedValue(ok({ enabled: isEnabled }));
  const analytics = createAnalyticsStub();
  let openInvite: (() => void) | undefined;
  let renderCount = 0;
  function Capture() {
    openInvite = useInviteEntry('friend_limit_dialog');
    renderCount += 1;
    return null;
  }
  await renderScreen(<Capture />, {
    di: createTestDi({ ports: { analytics, httpClient: publicHttpClient } }),
  });

  return {
    analytics,
    getOpenInvite: () => openInvite,
    getRenderCount: () => renderCount,
  };
}

describe('useInviteEntry', () => {
  it('초대를 쓸 수 있으면 길을 열고 누르면 진입점을 남긴다', async () => {
    // Given
    const { analytics, getOpenInvite } = await renderInviteEntry(true);
    await waitFor(() => expect(getOpenInvite()).toBeDefined());

    // When
    getOpenInvite()?.();

    // Then
    expect(analytics.events).toContainEqual([
      'invite_entry_tapped',
      {
        entry: 'friend_limit_dialog',
      },
    ]);
  });

  it('초대가 꺼져 있으면 안내를 만들지 않아 구독 안내만 남긴다', async () => {
    // Given
    const { getOpenInvite, getRenderCount } = await renderInviteEntry(false);

    // When
    await waitFor(() => expect(getRenderCount()).toBeGreaterThan(1));

    // Then
    expect(getOpenInvite()).toBeUndefined();
  });
});
