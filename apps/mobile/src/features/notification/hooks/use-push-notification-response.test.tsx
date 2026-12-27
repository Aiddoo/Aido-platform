import { ok } from '@src/core/errors/result';
import type { AuthStatus } from '@src/core/session/auth-status';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { fromEpochMs } from '@src/shared/date/instant';
import { NetworkError, ServerError } from '@src/shared/errors';
import {
  createAnalyticsStub,
  createErrorReporterStub,
  createHttpClientStub,
  createAppLoggerStub,
  createPendingResponse,
  createPushNotificationGatewayStub,
  createTestDi,
} from '@src/testing/core';
import { renderAppRoute } from '@src/testing/render-route-hook';
import { noop } from 'es-toolkit';
import { Slot } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { createMarkReadResponseDto } from '../__tests__/notification.fixtures';
import { parsePushNotificationResponse } from '../apis/push-notification-response.mapper';
import { NOTIFICATION_ENTRY_HOLD_MAX_MS } from '../constants/notification.constants';
import { usePushNotificationResponse } from './use-push-notification-response';

jest.unmock('expo-router');

const RESPONSE = {
  id: 'response-1',
  actionIdentifier: 'default',
  data: { notificationId: 0, type: 'FOLLOW_NEW', action: { type: 'NONE' } },
};

/** 슬롯이 이 OS 응답을 부르는 id */
function toResponseId(actionIdentifier: string) {
  return parsePushNotificationResponse(
    { ...RESPONSE, actionIdentifier },
    { receivedAt: fromEpochMs(0), isLaunchResponse: false, appState: 'active', activeSince: null },
  ).response.id;
}

const RESPONSE_ID = toResponseId(RESPONSE.actionIdentifier);

async function setup({ status }: { status: AuthStatus }) {
  const gateway = createPushNotificationGatewayStub();
  const logger = createAppLoggerStub();
  const authSessionStore = createAuthSessionStoreStub(status);
  const httpClient = createHttpClientStub();
  const analytics = createAnalyticsStub();
  const errorReporter = createErrorReporterStub();
  const invalidateByType = jest.fn(async () => undefined);
  const di = createTestDi({
    ports: { httpClient, pushNotification: gateway, logger, analytics, errorReporter },
    seeds: { authSessionStore },
  });

  function Layout() {
    usePushNotificationResponse({ invalidateByType });
    return <Slot />;
  }

  await renderAppRoute(
    { _layout: Layout, index: () => null },
    { url: '/', di, withLocalDate: true },
  );
  return {
    gateway,
    httpClient,
    analytics,
    errorReporter,
    invalidateByType,
    logger,
    store: di.pushNotificationEntryStore,
    changeStatus: (next: AuthStatus) => act(async () => authSessionStore.setStatus(next)),
    // 로그아웃은 토큰을 지워 세션 세대를 올리고 상태를 바꾼다
    signOut: () =>
      act(async () => {
        await di.tokenStore.clear();
        authSessionStore.setStatus('unauthenticated');
      }),
  };
}

describe('usePushNotificationResponse', () => {
  it('눌린 응답을 슬롯에 받고 같은 알림이면 다시 받지 않는다', async () => {
    // Given
    const { gateway, store } = await setup({ status: 'unauthenticated' });
    const listener = jest.fn();
    store.subscribe(listener);

    // When
    await act(async () => gateway.emitResponse(RESPONSE));
    await act(async () => gateway.emitResponse(RESPONSE));

    // Then
    expect(store.getSnapshot().pending?.id).toBe(RESPONSE_ID);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('버튼을 눌러 처리한 알림의 본문을 누르면 새 응답으로 받고, 그 응답이 두 번 와도 한 번만 받는다', async () => {
    // Given
    const { gateway, store } = await setup({ status: 'unauthenticated' });
    // Android 알림 버튼은 알림을 닫지 않아 같은 알림의 본문을 다시 누를 수 있다
    await act(async () => gateway.emitResponse({ ...RESPONSE, actionIdentifier: 'complete' }));
    await act(async () => store.settle(toResponseId('complete')));
    const listener = jest.fn();
    store.subscribe(listener);

    // When
    await act(async () => gateway.emitResponse(RESPONSE));
    await act(async () => gateway.emitResponse(RESPONSE));

    // Then
    expect(store.getSnapshot().pending?.id).toBe(RESPONSE_ID);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('서버의 새 navigation은 버려 알림함으로 열고 버린 칸의 경로를 남긴다', async () => {
    // Given
    const { gateway, logger, store } = await setup({ status: 'authenticated' });

    // When
    await act(async () =>
      gateway.emitResponse({
        ...RESPONSE,
        data: { ...RESPONSE.data, navigation: { kind: 'NEW_SCREEN' } },
      }),
    );

    // Then
    expect(store.getSnapshot().ready?.destination).toEqual({
      kind: 'route',
      href: '/notifications',
    });
    expect(logger.warn).toHaveBeenCalledWith('notification.push.parse-dropped', {
      source: 'response',
      responseId: 'response-1',
      droppedPaths: 'navigation.kind',
      isReadable: true,
    });
  });

  it('누른 알림 타입이 바꾸는 화면을 열기 전에 한 번 다시 받는다', async () => {
    // Given
    const { gateway, invalidateByType, store } = await setup({ status: 'authenticated' });

    // When
    await act(async () => gateway.emitResponse(RESPONSE));

    // Then
    expect(store.getSnapshot().ready?.destination).toEqual({
      kind: 'route',
      href: '/notifications',
    });
    expect(invalidateByType.mock.calls).toEqual([['FOLLOW_NEW']]);
  });

  it('로그아웃하면 슬롯과 마지막 응답을 지운다', async () => {
    // Given
    const { gateway, store, changeStatus } = await setup({ status: 'authenticated' });
    gateway.setLastResponse(RESPONSE);

    // When
    await changeStatus('unauthenticated');

    // Then
    expect(store.getSnapshot().pending).toBeNull();
    expect(gateway.getLastResponse()).toBeNull();
  });

  it('마지막 응답 지우기가 실패해도 경고만 남긴다', async () => {
    // Given
    const { gateway, logger, changeStatus } = await setup({ status: 'authenticated' });
    gateway.clearLastResponse.mockImplementation(() => {
      throw new Error('unavailable');
    });

    // When
    await changeStatus('unauthenticated');

    // Then
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('미인증 상태에서 받은 응답은 잠금 해제나 로그인 전까지 슬롯에 남는다', async () => {
    // Given
    const { gateway, store, changeStatus } = await setup({ status: 'unauthenticated' });
    await act(async () => gateway.emitResponse(RESPONSE));

    // When
    await changeStatus('locked');

    // Then
    expect(store.getSnapshot().pending?.id).toBe(RESPONSE_ID);
  });

  it('Index가 이동하지 못해도 상한이 지나면 슬롯을 비워 갇히지 않는다', async () => {
    // Given
    const { gateway, logger, store } = await setup({ status: 'authenticated' });

    // When
    await act(async () => gateway.emitResponse(RESPONSE));
    expect(store.getSnapshot().ready?.response.id).toBe(RESPONSE_ID);

    // Then
    await waitFor(() => expect(store.getSnapshot().ready).toBeNull(), {
      timeout: NOTIFICATION_ENTRY_HOLD_MAX_MS + 1000,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('Index가 이동하지 못해 피드로 보내도 서버 기록이 있는 알림은 열람을 남긴다', async () => {
    // Given
    const { gateway, httpClient, store } = await setup({ status: 'authenticated' });

    // When
    await act(async () =>
      gateway.emitResponse({ ...RESPONSE, data: { ...RESPONSE.data, notificationId: 75 } }),
    );

    // Then
    await waitFor(() => expect(store.getSnapshot().ready).toBeNull(), {
      timeout: NOTIFICATION_ENTRY_HOLD_MAX_MS + 1000,
    });
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledWith('v1/notifications/75/opened'));
  });

  it('수신 거부를 보내는 사이 로그아웃하면 끝난 결과를 기록하거나 응답을 다시 지우지 않는다', async () => {
    // Given
    const { gateway, httpClient, analytics, signOut } = await setup({
      status: 'authenticated',
    });
    const optOut = createPendingResponse(
      ok({ optedOut: true, marketingPushWithdrawnAt: '2026-11-09T03:00:00.000Z' }),
    );
    httpClient.post.mockReturnValueOnce(optOut.response);
    await act(async () =>
      gateway.emitResponse({
        ...RESPONSE,
        id: 'opt-out',
        actionIdentifier: 'MARKETING_OPT_OUT',
        data: { ...RESPONSE.data, marketingOptOutToken: 'token-1' },
      }),
    );
    await signOut();
    gateway.clearLastResponse.mockClear();

    // When
    await act(async () => optOut.settle());

    // Then
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_opted_out',
      expect.anything(),
    );
    expect(gateway.clearLastResponse).not.toHaveBeenCalled();
  });

  it.each([
    { scenario: '서버 오류(5xx)', error: new ServerError(500), reportCount: 1 },
    { scenario: '연결 끊김', error: new NetworkError(), reportCount: 0 },
  ])(
    '수신 거부가 $scenario로 실패하면 다음에 다시 보내고 예상하지 못한 실패만 $reportCount번 보고한다',
    async ({ error, reportCount }) => {
      // Given
      const { gateway, httpClient, errorReporter } = await setup({ status: 'authenticated' });
      httpClient.post.mockRejectedValueOnce(error);

      // When
      await act(async () =>
        gateway.emitResponse({
          ...RESPONSE,
          id: 'opt-out',
          actionIdentifier: 'MARKETING_OPT_OUT',
          data: { ...RESPONSE.data, marketingOptOutToken: 'token-1' },
        }),
      );

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalled());
      await act(async () => {});
      expect(errorReporter.captureException).toHaveBeenCalledTimes(reportCount);
      expect(gateway.clearLastResponse).not.toHaveBeenCalled();
    },
  );

  it('처리한 응답은 입구 훅이 다시 마운트돼 OS가 같은 응답을 다시 줘도 다시 읽거나 열지 않는다', async () => {
    // Given
    const gateway = createPushNotificationGatewayStub();
    // OS 마지막 응답 지우기가 실패해 다시 마운트돼도 같은 응답이 남는다
    gateway.clearLastResponse.mockImplementation(noop);
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(ok(createMarkReadResponseDto()));
    httpClient.post.mockResolvedValue(ok({ opened: true }));
    const analytics = createAnalyticsStub();
    const di = createTestDi({
      ports: { httpClient, pushNotification: gateway, analytics },
      seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
    });
    // 앱 화면 안이라 입구 훅이 직접 연다
    di.pushNotificationEntryStore.markAppEntry(false);
    function Watcher() {
      usePushNotificationResponse({ invalidateByType: async () => undefined });
      return null;
    }
    function Layout() {
      const [mountKey, setMountKey] = useState(0);
      return (
        <>
          <Watcher key={mountKey} />
          <Pressable accessibilityRole="button" onPress={() => setMountKey((key) => key + 1)}>
            <Text>다시 마운트</Text>
          </Pressable>
          <Slot />
        </>
      );
    }
    await renderAppRoute(
      { _layout: Layout, index: () => null },
      { url: '/', di, withLocalDate: true },
    );
    const response = {
      ...RESPONSE,
      data: { ...RESPONSE.data, notificationId: 7, navigation: { kind: 'NONE' } },
    };
    gateway.setLastResponse(response);
    await act(async () => gateway.emitResponse(response));
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));

    // When
    await act(async () => fireEvent.press(screen.getByRole('button', { name: '다시 마운트' })));

    // Then
    expect(gateway.getLastResponse()).toEqual(response);
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
  });

  it('수신 거부 버튼을 처리하면 그 알림을 알림 센터에서 지운다', async () => {
    // Given
    const { gateway, httpClient } = await setup({ status: 'authenticated' });
    httpClient.post.mockResolvedValueOnce(
      ok({ optedOut: true, marketingPushWithdrawnAt: '2026-11-09T03:00:00.000Z' }),
    );

    // When
    await act(async () =>
      gateway.emitResponse({
        ...RESPONSE,
        id: 'opt-out',
        actionIdentifier: 'MARKETING_OPT_OUT',
        data: { ...RESPONSE.data, marketingOptOutToken: 'token-1' },
      }),
    );

    // Then
    await waitFor(() => expect(gateway.dismissNotification).toHaveBeenCalledWith('opt-out'));
  });

  it('본문을 눌러 연 알림은 지우지 않는다', async () => {
    // Given
    const { gateway, httpClient, store } = await setup({ status: 'authenticated' });
    httpClient.patch.mockResolvedValue(ok(createMarkReadResponseDto()));
    httpClient.post.mockResolvedValue(ok({ opened: true }));
    // 앱 화면 안이라 입구 훅이 직접 열고 응답을 끝낸다
    await act(async () => store.markAppEntry(false));

    // When
    await act(async () =>
      gateway.emitResponse({
        ...RESPONSE,
        data: { ...RESPONSE.data, notificationId: 7, navigation: { kind: 'NONE' } },
      }),
    );

    // Then
    await waitFor(() => expect(gateway.clearLastResponse).toHaveBeenCalled());
    expect(store.getSnapshot().ready).toBeNull();
    expect(gateway.dismissNotification).not.toHaveBeenCalled();
  });

  it('연 뒤의 기록이 던져도 응답을 끝내 슬롯을 비우고 다음 알림을 연다', async () => {
    // Given
    const { gateway, httpClient, analytics, logger, store } = await setup({
      status: 'authenticated',
    });
    httpClient.patch.mockResolvedValue(ok(createMarkReadResponseDto()));
    httpClient.post.mockResolvedValue(ok({ opened: true }));
    // 분석이 던지고 그 경고까지 던지면 열림 기록 전체가 던진다
    analytics.trackEvent.mockImplementation(() => {
      throw new Error('analytics down');
    });
    logger.warn.mockImplementation((event) => {
      if (event === 'notification.open-analytics.failed') {
        throw new Error('logger down');
      }
    });
    await act(async () => store.markAppEntry(false));
    const openNoneResponse = (id: string) =>
      act(async () =>
        gateway.emitResponse({
          ...RESPONSE,
          id,
          data: { ...RESPONSE.data, notificationId: 7, navigation: { kind: 'NONE' } },
        }),
      );

    // When
    await openNoneResponse('response-1');
    await waitFor(() => expect(gateway.clearLastResponse).toHaveBeenCalledTimes(1));
    await openNoneResponse('response-2');

    // Then
    await waitFor(() => expect(gateway.clearLastResponse).toHaveBeenCalledTimes(2));
    expect(store.getSnapshot().ready).toBeNull();
    expect(store.getSnapshot().pending).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith('notification.response.open-failed', {
      error: 'logger down',
    });
  });

  it('처리한 버튼 알림을 지우지 못해도 경고만 남긴다', async () => {
    // Given
    const { gateway, httpClient, logger } = await setup({ status: 'authenticated' });
    httpClient.post.mockResolvedValueOnce(
      ok({ optedOut: true, marketingPushWithdrawnAt: '2026-11-09T03:00:00.000Z' }),
    );
    gateway.dismissNotification.mockRejectedValueOnce(new Error('unavailable'));

    // When
    await act(async () =>
      gateway.emitResponse({
        ...RESPONSE,
        id: 'opt-out',
        actionIdentifier: 'MARKETING_OPT_OUT',
        data: { ...RESPONSE.data, marketingOptOutToken: 'token-1' },
      }),
    );

    // Then
    await waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith('notification.action-notification-dismiss.failed', {
        error: 'unavailable',
      }),
    );
  });

  it('언마운트 전까지 응답 리스너는 하나다', async () => {
    // Given
    const { gateway } = await setup({ status: 'unauthenticated' });

    // When
    const count = gateway.getListenerCount();

    // Then
    expect(count).toBe(1);
  });
});
