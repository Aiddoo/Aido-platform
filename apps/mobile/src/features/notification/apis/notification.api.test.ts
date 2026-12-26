import { fail, ok } from '@src/core/errors/result';
import { NetworkError } from '@src/shared/errors';
import { createHttpClientStub } from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { noop } from 'es-toolkit';

import {
  createMarkReadResponseDto,
  createNotificationApiError,
} from '../__tests__/notification.fixtures';
import { NOTIFICATION_READ_BUDGET_MS } from '../constants/notification.constants';
import { NotificationApi } from './notification.api';

describe('NotificationApi.markAsReadAndCheckOwnership', () => {
  setupFakeTimersPerTest();

  function setup() {
    const httpClient = createHttpClientStub();
    return {
      httpClient,
      api: new NotificationApi({
        authHttpClient: httpClient,
        publicHttpClient: httpClient,
      }),
    };
  }

  it('읽음이 성공하면 내 알림이다', async () => {
    // Given
    const { httpClient, api } = setup();
    httpClient.patch.mockResolvedValue(ok(createMarkReadResponseDto()));

    // When
    const ownership = await api.markAsReadAndCheckOwnership(7);

    // Then
    expect(ownership).toBe('ok');
  });

  it.each([
    { code: 'NOTIFICATION_1004', status: 404 },
    { code: 'NOTIFICATION_1005', status: 403 },
  ] as const)('읽음이 $code면 다른 계정 알림이다', async ({ code, status }) => {
    // Given
    const { httpClient, api } = setup();
    httpClient.patch.mockResolvedValue(fail(createNotificationApiError({ code, status })));

    // When
    const ownership = await api.markAsReadAndCheckOwnership(7);

    // Then
    expect(ownership).toBe('foreign');
  });

  it('다른 4xx와 네트워크 실패는 모르는 것이다', async () => {
    // Given
    const { httpClient, api } = setup();
    httpClient.patch.mockResolvedValueOnce(fail(createNotificationApiError({ status: 400 })));
    httpClient.patch.mockRejectedValueOnce(new NetworkError());

    // When
    const rejected = await api.markAsReadAndCheckOwnership(7);
    const offline = await api.markAsReadAndCheckOwnership(7);

    // Then
    expect(rejected).toBe('unknown');
    expect(offline).toBe('unknown');
  });

  it('응답이 예산을 넘기면 기다리지 않고 모르는 것으로 끝난다', async () => {
    // Given
    const { httpClient, api } = setup();
    httpClient.patch.mockReturnValue(new Promise(noop));

    // When
    const ownership = api.markAsReadAndCheckOwnership(7);
    await jest.advanceTimersByTimeAsync(NOTIFICATION_READ_BUDGET_MS);

    // Then
    await expect(ownership).resolves.toBe('unknown');
  });

  it('ID가 0이면 묻지 않는다', async () => {
    // Given
    const { httpClient, api } = setup();

    // When
    const ownership = await api.markAsReadAndCheckOwnership(0);

    // Then
    expect(ownership).toBe('ok');
    expect(httpClient.patch).not.toHaveBeenCalled();
  });
});
