import { createAppLoggerStub } from '@src/testing/ports/app-logger.stub';
import * as Notifications from 'expo-notifications';

import { createExpoPushNotificationGateway } from './expo-push-notification-gateway';

jest.mock('expo-notifications', () => ({
  IosAuthorizationStatus: {
    NOT_DETERMINED: 0,
    DENIED: 1,
    AUTHORIZED: 2,
    PROVISIONAL: 3,
    EPHEMERAL: 4,
  },
  setNotificationHandler: jest.fn(),
  setBadgeCountAsync: jest.fn(),
  dismissAllNotificationsAsync: jest.fn(),
}));

describe('createExpoPushNotificationGateway (Android)', () => {
  it('안 읽은 수가 0이 되어도 알림을 건드리지 않고 세션 종료 때만 모두 지운다', async () => {
    // Given
    const gateway = createExpoPushNotificationGateway(createAppLoggerStub());

    // When
    await gateway.setBadgeCount(3);
    await gateway.setBadgeCount(0);

    // Then
    expect(Notifications.setBadgeCountAsync).not.toHaveBeenCalled();
    expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled();

    // When
    await gateway.dismissDelivered();

    // Then
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
  });
});
