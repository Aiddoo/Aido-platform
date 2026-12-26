import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import {
  createAnalyticsStub,
  createIncomingLinkGatewayStub,
  createTestDi,
  getTrackedEvents,
  type TestDi,
} from '@src/testing/core';
// 생성된 typed routes가 없는 CI에서는 useSegments 반환이 [string]으로 좁아져 공용 mock의 jest.fn을 직접 쓴다
import { useSegments } from '@src/testing/mocks/expo-router';
import { renderScreenHook } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act } from '@testing-library/react-native';
import { useLinkingURL } from 'expo-linking';
import { router, usePathname } from 'expo-router';

import { useWidgetAppEntry } from './use-widget-app-entry';

let authSessionStore = createAuthSessionStoreStub('loading');
let analytics = createAnalyticsStub();
let incomingLink = createIncomingLinkGatewayStub();
const linkListeners = new Set<(url: string) => void>();

/** 실행 중인 앱에 위젯 링크가 들어온다(Linking `url` 이벤트, 탭마다 한 번) */
async function openLink(url: string) {
  await act(() => {
    for (const listener of linkListeners) {
      listener(url);
    }
  });
}

describe('useWidgetAppEntry', () => {
  setupFakeTimersPerTest({ now: new Date('2026-10-05T00:00:00Z') });

  let di: TestDi;
  let frames: Map<number, FrameRequestCallback>;
  let nextFrameId: number;

  async function flushFrames() {
    await act(() => {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) {
        callback(Date.now());
      }
    });
  }

  function authenticate() {
    authSessionStore.setStatus('authenticated');
    useSegments.mockReturnValue(['(app)', '(tabs)', 'feed']);
    jest.mocked(usePathname).mockReturnValue('/feed');
  }

  beforeEach(() => {
    jest.clearAllMocks();
    frames = new Map();
    nextFrameId = 0;
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation((callback) => {
      const id = ++nextFrameId;
      frames.set(id, callback);
      return id;
    });
    jest.spyOn(global, 'cancelAnimationFrame').mockImplementation((id) => {
      if (typeof id === 'number') {
        frames.delete(id);
      }
    });
    authSessionStore = createAuthSessionStoreStub('loading');
    analytics = createAnalyticsStub();
    linkListeners.clear();
    incomingLink = createIncomingLinkGatewayStub();
    incomingLink.subscribe.mockImplementation((listener) => {
      linkListeners.add(listener);
      return () => linkListeners.delete(listener);
    });
    useSegments.mockReturnValue(['loading']);
    jest.mocked(usePathname).mockReturnValue('/loading');
    jest.mocked(useLinkingURL).mockReturnValue('aido://todo/12');
    di = createTestDi({
      ports: { analytics, incomingLink },
      seeds: { authSessionStore },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('꺼진 앱을 연 위젯 링크는 인증을 복원한 뒤 한 번만 연다', async () => {
    // Given
    const hook = await renderScreenHook(useWidgetAppEntry, { di });
    expect(frames.size).toBe(0);

    // When
    authenticate();
    await hook.rerender(undefined);
    await flushFrames();
    await hook.rerender(undefined);
    await flushFrames();

    // Then
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/todo/[todoId]',
      params: { todoId: '12' },
    });
    expect(getTrackedEvents(analytics, 'widget_opened')).toEqual([{ destination: 'todo' }]);
  });

  it('Router가 이미 그 화면을 열었으면 다시 이동하지 않고 연 것만 센다', async () => {
    // Given
    const hook = await renderScreenHook(useWidgetAppEntry, { di });

    // When
    authenticate();
    jest.mocked(usePathname).mockReturnValue('/todo/12');
    await hook.rerender(undefined);
    await flushFrames();

    // Then
    expect(router.navigate).not.toHaveBeenCalled();
    expect(getTrackedEvents(analytics, 'widget_opened')).toEqual([{ destination: 'todo' }]);
  });

  it('켜진 앱에 들어온 위젯 링크는 Router가 열고 탭마다 센다', async () => {
    // Given
    authenticate();
    jest.mocked(useLinkingURL).mockReturnValue(null);
    await renderScreenHook(useWidgetAppEntry, { di });

    // When
    // 위젯 본문은 늘 같은 URL이라 Linking 상태 값은 두 번째 탭에 바뀌지 않는다
    await openLink('aido://feed?date=today');
    await openLink('aido://feed?date=today');
    await openLink('aido://feed?date=today&action=add-todo');
    await flushFrames();

    // Then
    expect(router.navigate).not.toHaveBeenCalled();
    expect(getTrackedEvents(analytics, 'widget_opened')).toEqual([
      { destination: 'feed' },
      { destination: 'feed' },
      { destination: 'add_todo' },
    ]);
  });

  it('로그아웃으로 정해지면 받아 둔 링크를 버려 다시 로그인해도 열지 않는다', async () => {
    // Given
    const hook = await renderScreenHook(useWidgetAppEntry, { di });

    // When
    await act(() => authSessionStore.setStatus('unauthenticated'));
    authenticate();
    await hook.rerender(undefined);
    await flushFrames();

    // Then
    expect(router.navigate).not.toHaveBeenCalled();
    expect(getTrackedEvents(analytics, 'widget_opened')).toEqual([]);
  });

  it('화면이 해제되면 예약한 이동을 취소한다', async () => {
    // Given
    authenticate();
    const hook = await renderScreenHook(useWidgetAppEntry, { di });
    expect(frames.size).toBe(1);

    // When
    await hook.unmount();
    await flushFrames();

    // Then
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
