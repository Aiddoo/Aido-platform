import '@src/shared/i18n/init';
import { i18n } from '@src/shared/i18n';
import {
  createAppLoggerStub,
  createPushNotificationGatewayStub,
  createTestDi,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, waitFor } from '@testing-library/react-native';

import { useRegisterNotificationCategories } from './use-register-notification-categories';

describe('useRegisterNotificationCategories', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ko');
  });

  it('서버 categoryId마다 버튼을 등록하고, 리마인드 알림 버튼은 누르면 앱을 연다', async () => {
    // Given
    await i18n.changeLanguage('ko');
    const gateway = createPushNotificationGatewayStub();

    // When
    await renderScreenHook(() => useRegisterNotificationCategories(), {
      di: createTestDi({ ports: { pushNotification: gateway } }),
    });

    // Then
    expect(gateway.setCategories).toHaveBeenCalledTimes(1);
    expect(gateway.setCategories).toHaveBeenCalledWith([
      {
        identifier: 'MARKETING',
        actions: [
          {
            identifier: 'MARKETING_OPT_OUT',
            title: '광고성 푸시 그만 받기',
            opensAppToForeground: true,
          },
        ],
      },
      {
        identifier: 'TODO_REMINDER',
        actions: [
          { identifier: 'complete', title: '완료', opensAppToForeground: true },
          { identifier: 'snooze', title: '10분 뒤 다시', opensAppToForeground: true },
        ],
      },
    ]);
  });

  it('앱 안에서 언어를 바꾸면 버튼 문구를 새 언어로 다시 등록한다', async () => {
    // Given
    await i18n.changeLanguage('ko');
    const gateway = createPushNotificationGatewayStub();
    await renderScreenHook(() => useRegisterNotificationCategories(), {
      di: createTestDi({ ports: { pushNotification: gateway } }),
    });

    // When
    await act(async () => {
      await i18n.changeLanguage('en');
    });

    // Then
    const titles = gateway.setCategories.mock.calls.map(([categories]) =>
      categories.flatMap(({ actions }) => actions.map(({ title }) => title)),
    );
    expect(titles).toEqual([
      ['광고성 푸시 그만 받기', '완료', '10분 뒤 다시'],
      ['Turn off promotional notifications', 'Done', 'Remind in 10 min'],
    ]);
  });

  it('등록이 실패해도 다음 언어 변경 때 모든 버튼을 다시 등록한다', async () => {
    // Given
    await i18n.changeLanguage('ko');
    const logger = createAppLoggerStub();
    const gateway = createPushNotificationGatewayStub();
    gateway.setCategories.mockRejectedValueOnce(new Error('registration failed'));
    await renderScreenHook(() => useRegisterNotificationCategories(), {
      di: createTestDi({ ports: { logger, pushNotification: gateway } }),
    });
    await waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith('notification.category-registration.failed', {
        error: 'registration failed',
      }),
    );

    // When
    await act(async () => {
      await i18n.changeLanguage('en');
    });

    // Then
    expect(gateway.setCategories).toHaveBeenCalledTimes(2);
    expect(gateway.setCategories).toHaveBeenLastCalledWith([
      expect.objectContaining({ identifier: 'MARKETING' }),
      expect.objectContaining({ identifier: 'TODO_REMINDER' }),
    ]);
  });
});
