import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { createConsentDto } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { NetworkError } from '@src/shared/errors/infra-error';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createTestDi,
  getTrackedEvents,
  respondByPath,
  silenceConsole,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ComponentType } from 'react';

import NotificationSettingsScreen from '../../../../app/(app)/(tabs)/(me,todos)/settings/notifications/index';
import PushSettingsScreen from '../../../../app/(app)/(tabs)/(me,todos)/settings/notifications/push';
import ReminderSettingsScreen from '../../../../app/(app)/(tabs)/(me,todos)/settings/notifications/reminder';
import WeatherSettingsScreen from '../../../../app/(app)/(tabs)/(me,todos)/settings/notifications/weather';

const PREFERENCE_PATH = 'v1/auth/preference';
const TIME_FORMAT_SWITCH = /^24시간제/;

/** 화면이 읽는 조회 셋. 설정 응답만 테스트마다 다르다 */
function respondToSettings(httpClient: ReturnType<typeof createHttpClientStub>) {
  httpClient.get.mockImplementation(
    respondByPath({
      [PREFERENCE_PATH]: ok(createPreferenceDto()),
      'v1/auth/consent': ok(createConsentDto()),
      'v1/entitlements': ok(createEntitlementSnapshotDto()),
    }),
  );
}

async function renderNotificationSettings(
  httpClient: ReturnType<typeof createHttpClientStub>,
  Screen: ComponentType = NotificationSettingsScreen,
) {
  const analytics = createAnalyticsStub();
  await renderScreen(<Screen />, {
    di: createTestDi({ ports: { httpClient, analytics } }),
    withLocalDate: true,
    withOverlay: true,
  });

  return { analytics };
}

describe('NotificationSettingsScreen', () => {
  it('24시간제를 켜면 시간 표시만 한 번 저장하고 알림 시각을 24시간제로 보인다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    respondToSettings(httpClient);
    httpClient.patch.mockResolvedValue(ok(createPreferenceDto({ timeFormat: 'TWENTY_FOUR_HOUR' })));
    const { analytics } = await renderNotificationSettings(httpClient);
    expect(await screen.findByText('오전 8:00')).toBeOnTheScreen();
    expect(screen.getByText('오후 9:00')).toBeOnTheScreen();

    // When
    await userEvent.press(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH }));

    // Then
    expect(await screen.findByText('08:00')).toBeOnTheScreen();
    expect(screen.getByText('21:00')).toBeOnTheScreen();
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    expect(httpClient.patch).toHaveBeenCalledWith(PREFERENCE_PATH, {
      timeFormat: 'TWENTY_FOUR_HOUR',
    });
    await waitFor(() =>
      expect(getTrackedEvents(analytics, 'settings_changed')).toEqual([
        { setting: 'timeFormat', value: 'TWENTY_FOUR_HOUR' },
      ]),
    );
  });

  it('연결이 없어 저장하지 못하면 알리고 시간 표시를 원래 값으로 되돌린다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    respondToSettings(httpClient);
    httpClient.patch.mockRejectedValue(new NetworkError());
    await renderNotificationSettings(httpClient);
    await screen.findByText('오전 8:00');

    // When
    await userEvent.press(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH }));

    // Then
    expect(await screen.findByText('인터넷 연결을 확인해주세요')).toBeOnTheScreen();
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH })).not.toBeChecked(),
    );
    expect(screen.getByText('오전 8:00')).toBeOnTheScreen();
    expect(screen.getByText('오후 9:00')).toBeOnTheScreen();
  });

  it('설정을 받지 못하면 다시 시도를 보이고 누르면 다시 받아 설정을 보인다', async () => {
    // Given
    // 조회 경계가 잡은 오류를 React가 console.error로 다시 찍는다
    silenceConsole('error');
    const httpClient = createHttpClientStub();
    let preferenceRequestCount = 0;
    httpClient.get.mockImplementation(
      respondByPath({
        'v1/auth/consent': ok(createConsentDto()),
        'v1/entitlements': ok(createEntitlementSnapshotDto()),
        [PREFERENCE_PATH]: async () => {
          preferenceRequestCount += 1;
          if (preferenceRequestCount === 1) {
            throw new NetworkError();
          }
          return ok(createPreferenceDto());
        },
      }),
    );
    await renderNotificationSettings(httpClient);

    // When
    await fireEvent.press(await screen.findByRole('button', { name: '다시 시도' }));

    // Then
    expect(await screen.findByText('오전 8:00')).toBeOnTheScreen();
    expect(screen.getByText('오후 9:00')).toBeOnTheScreen();
    expect(preferenceRequestCount).toBe(2);
  });

  it.each([
    ['push', PushSettingsScreen],
    ['reminder', ReminderSettingsScreen],
    ['weather', WeatherSettingsScreen],
  ])('예전에 나뉘어 있던 %s 주소도 모든 알림이 있는 화면을 연다', async (_route, Screen) => {
    // Given
    const httpClient = createHttpClientStub();
    respondToSettings(httpClient);

    // When
    await renderNotificationSettings(httpClient, Screen);

    // Then
    expect(await screen.findByRole('switch', { name: /^푸시 알림/ })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: /^야간 푸시 알림/ })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: /^AI 제안/ })).toBeOnTheScreen();
    expect(screen.getByText('오전 리마인드')).toBeOnTheScreen();
    expect(screen.getByText('오후 리마인드')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: /^날씨 알림/ })).toBeOnTheScreen();
    expect(screen.getByText('아침 날씨 알림')).toBeOnTheScreen();
    expect(screen.getByText('저녁 날씨 알림')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH })).toBeOnTheScreen();
    expect(await screen.findByRole('switch', { name: /^마케팅 수신 동의/ })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: /^광고성 앱 푸시/ })).toBeOnTheScreen();
  });

  it('저장하는 동안 다시 눌러도 잠기지 않고 누른 차례대로 저장해 마지막 값이 남는다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    respondToSettings(httpClient);
    const turnOn = createPendingResponse(
      ok(createPreferenceDto({ timeFormat: 'TWENTY_FOUR_HOUR' })),
    );
    httpClient.patch
      .mockImplementationOnce(() => turnOn.response)
      .mockResolvedValueOnce(ok(createPreferenceDto({ timeFormat: 'TWELVE_HOUR' })));
    await renderNotificationSettings(httpClient);
    await userEvent.press(await screen.findByRole('switch', { name: TIME_FORMAT_SWITCH }));
    await screen.findByText('08:00');

    // When
    await userEvent.press(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH }));
    const patchCountWhileSaving = httpClient.patch.mock.calls.length;
    await act(async () => {
      turnOn.settle();
      await turnOn.response;
    });

    // Then
    expect(patchCountWhileSaving).toBe(1);
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(2));
    expect(httpClient.patch).toHaveBeenLastCalledWith(PREFERENCE_PATH, {
      timeFormat: 'TWELVE_HOUR',
    });
    expect(await screen.findByText('오전 8:00')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: TIME_FORMAT_SWITCH })).not.toBeChecked();
  });
});
