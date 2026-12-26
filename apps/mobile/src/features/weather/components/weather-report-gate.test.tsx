import type { ApiError } from '@src/core/errors/api-error';
import type { Result } from '@src/core/errors/result';
import { LocationUnavailableError } from '@src/core/ports/location-gateway';
import { QueryErrorBoundary } from '@src/shared/ui';
import {
  createErrorReporterStub,
  createHttpClientStub,
  createLocationGatewayStub,
  createTestDi,
  createApiError,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { useSuspenseQuery } from '@tanstack/react-query';
import { screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { useGetWeatherReportQueryOptions } from '../queries/weather.queries';
import { WeatherReportGate } from './weather-report-gate';
import { WeatherScrollView } from './weather-scroll-view';

function ReportBlock() {
  const { data } = useSuspenseQuery(useGetWeatherReportQueryOptions());
  return <Text>{data.location.timezone}</Text>;
}

async function renderGate(
  response: Result<unknown, ApiError>,
  { notRegistered = <Text>위치 안내</Text> }: { notRegistered?: ReactNode } = {},
) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockResolvedValue(response);
  const deviceLocation = createLocationGatewayStub({
    permission: { status: 'granted', canAskAgain: true },
  });
  deviceLocation.getCoordinates.mockRejectedValue(
    new LocationUnavailableError('off', { reason: 'servicesOff' }),
  );
  const errorReporter = createErrorReporterStub();

  await renderScreen(
    <QueryErrorBoundary fallback={() => <Text>리포트 오류</Text>}>
      <WeatherReportGate fallback={notRegistered}>
        <WeatherReportGate.Suspense fallback={<Text>불러오는 중</Text>}>
          <ReportBlock />
        </WeatherReportGate.Suspense>
      </WeatherReportGate>
    </QueryErrorBoundary>,
    {
      di: createTestDi({
        ports: { httpClient, deviceLocation, errorReporter },
      }),
    },
  );
  return { errorReporter, httpClient };
}

describe('WeatherReportGate', () => {
  it('서버에 위치가 없으면(WEATHER_1902) 경계로 던지지 않고 위치 안내를 그린다', async () => {
    // Given
    const notRegistered = createApiError('WEATHER_1902', {
      message: '위치 정보가 등록되지 않았어요',
    });

    // When
    const { errorReporter } = await renderGate({ ok: false, error: notRegistered });

    // Then
    expect(await screen.findByText('위치 안내')).toBeOnTheScreen();
    expect(screen.queryByText('리포트 오류')).not.toBeOnTheScreen();
    // 경계가 잡았다면 expected-state breadcrumb가 남는다
    expect(errorReporter.addBreadcrumb).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: 'query_boundary_expected_state' }),
    );
  });

  it('위치 안내가 붙어도 리포트를 다시 받지 않는다', async () => {
    // Given
    const notRegistered = createApiError('WEATHER_1902', {
      message: '위치 정보가 등록되지 않았어요',
    });

    // When
    const { httpClient } = await renderGate(
      { ok: false, error: notRegistered },
      {
        // 화면처럼 하늘 배경을 구독하는 스크롤 안에 놓는다
        notRegistered: (
          <WeatherScrollView.Status>
            <WeatherReportGate.NotRegistered />
          </WeatherScrollView.Status>
        ),
      },
    );

    // Then
    expect(await screen.findByText('위치가 꺼져 있어요')).toBeOnTheScreen();
    expect(httpClient.get.mock.calls.filter(([url]) => url === 'v2/weather')).toHaveLength(1);
  });

  it('위치 미등록이 아닌 실패는 그대로 리포트 경계가 맡는다', async () => {
    // Given
    const unavailable = createApiError('WEATHER_1901', { message: '날씨 정보를 가져올 수 없어요' });

    // When
    await renderGate({ ok: false, error: unavailable });

    // Then
    expect(await screen.findByText('리포트 오류')).toBeOnTheScreen();
    expect(screen.queryByText('위치 안내')).not.toBeOnTheScreen();
  });
});
