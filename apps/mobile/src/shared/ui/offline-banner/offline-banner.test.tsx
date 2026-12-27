import '@src/shared/i18n/init';
import {
  createAnalyticsStub,
  createAppLifecycleGatewayStub,
  createTestDi,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { getTrackedEvents } from '@src/testing/tracked-events';
import { onlineManager } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react-native';

import { OfflineBanner } from './offline-banner';

const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

async function renderBanner() {
  const appLifecycle = createAppLifecycleGatewayStub();
  const analytics = createAnalyticsStub();
  await renderScreen(<OfflineBanner />, {
    di: createTestDi({ ports: { analytics, appLifecycle } }),
  });
  return { appLifecycle, analytics };
}

describe('OfflineBanner', () => {
  setupFakeTimersPerTest();
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('끊긴 채로 있으면 알리고 다시 연결되면 사라진다', async () => {
    // Given
    await renderBanner();

    // When
    await act(async () => onlineManager.setOnline(false));
    await wait(2_000);

    // Then
    expect(screen.getByTestId('offline-banner')).toBeOnTheScreen();

    // When
    await act(async () => onlineManager.setOnline(true));

    // Then
    expect(screen.queryByTestId('offline-banner')).not.toBeOnTheScreen();
  });

  it('뒤에서 오래 끊겨 있었어도 돌아와 곧 연결되면 알리지 않는다', async () => {
    // Given
    const { appLifecycle, analytics } = await renderBanner();
    await act(async () => appLifecycle.emit('background'));
    await act(async () => onlineManager.setOnline(false));
    await wait(60_000);

    // When
    await act(async () => appLifecycle.emit('active'));
    await wait(1_000);

    // Then
    expect(screen.queryByTestId('offline-banner')).not.toBeOnTheScreen();

    // When
    await act(async () => onlineManager.setOnline(true));
    await wait(5_000);

    // Then
    expect(screen.queryByTestId('offline-banner')).not.toBeOnTheScreen();
    expect(analytics.trackEvent).not.toHaveBeenCalled();
  });

  it('떠 있는 채로 앱을 나갔다 와도 그대로 있고 노출은 한 번만 센다', async () => {
    // Given
    const { appLifecycle, analytics } = await renderBanner();
    await act(async () => onlineManager.setOnline(false));
    await wait(2_000);

    // When
    await act(async () => appLifecycle.emit('background'));
    await act(async () => appLifecycle.emit('active'));

    // Then
    expect(screen.getByTestId('offline-banner')).toBeOnTheScreen();

    // When
    await wait(5_000);

    // Then
    expect(getTrackedEvents(analytics, 'offline_banner_shown')).toHaveLength(1);
  });
});
