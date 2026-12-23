import { LocationUnavailableError } from '@src/core/ports/location-gateway';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { createExternalLinkGatewayStub, createTestDi } from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, waitFor } from '@testing-library/react-native';

import { createSeoulLocationStub, createWeatherHttpClient } from '../__tests__/weather.test-utils';
import { useWeatherLocation } from './use-weather-location';
import { useWeatherLocationRecovery } from './use-weather-location-recovery';

async function renderRecovery(failure: LocationUnavailableError) {
  const deviceLocation = createSeoulLocationStub();
  deviceLocation.getCoordinates.mockRejectedValueOnce(failure);
  const externalLink = createExternalLinkGatewayStub();
  const { result } = await renderScreenHook(
    () => ({ location: useWeatherLocation(), recovery: useWeatherLocationRecovery() }),
    {
      di: createTestDi({
        ports: { httpClient: createWeatherHttpClient(), deviceLocation, externalLink },
      }),
    },
  );
  await waitFor(() => expect(result.current.location.status).toBe('unavailable'));
  return { result, deviceLocation, externalLink };
}

describe('useWeatherLocationRecovery', () => {
  setupFakeTimersPerTest();

  it('신호를 못 잡았으면 시스템 창 없이 위치를 다시 찾는다', async () => {
    // Given
    const { result, deviceLocation } = await renderRecovery(
      new LocationUnavailableError('timeout'),
    );

    // When
    await act(() => result.current.recovery.recover());

    // Then
    await waitFor(() => expect(result.current.location.status).toBe('ready'));
    expect(deviceLocation.turnOnServices).not.toHaveBeenCalled();
  });

  it('앱에서 켤 수 없는 기기는 설정 앱을 연다', async () => {
    // Given
    const { result, deviceLocation, externalLink } = await renderRecovery(
      new LocationUnavailableError('off', { reason: 'servicesOff' }),
    );
    deviceLocation.turnOnServices.mockResolvedValue('settingsOnly');

    // When
    await act(() => result.current.recovery.recover());

    // Then
    expect(externalLink.openSettings).toHaveBeenCalledTimes(1);
  });

  it('누르지 않아도 안내가 보이는 동안 30초마다 스스로 다시 찾는다', async () => {
    // Given
    const { result } = await renderRecovery(new LocationUnavailableError('timeout'));

    // When
    await act(() => jest.advanceTimersByTimeAsync(30 * SECOND_MS));

    // Then
    await waitFor(() => expect(result.current.location.status).toBe('ready'));
  });
});
