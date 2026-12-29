import { ok } from '@src/core/errors/result';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { createNotification } from '@src/features/notification/__tests__/notification.fixtures';
import { NOTIFICATION_QUERY_KEYS } from '@src/features/notification/queries/notification-query-keys';
import { createWeatherReportDto } from '@src/features/weather/__tests__/weather-report.fixtures';
import { WEATHER_QUERY_KEYS } from '@src/features/weather/queries/weather-query-keys';
import { useGetWeatherReportQueryOptions } from '@src/features/weather/queries/weather.queries';
import { PERSISTED_QUERY_OPTIONS } from '@src/shared/constants/query-persistence';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { i18n } from '@src/shared/i18n';
import { LanguageProvider, useLanguage } from '@src/shared/providers/language-provider';
import {
  createAppLifecycleGatewayStub,
  createHttpClientStub,
  createMemoryObservableSyncStorage,
  createMemorySyncStorage,
  createTestDi,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { focusManager, onlineManager, useQuery } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import { type PropsWithChildren, useState } from 'react';

import { createQueryCacheStorage } from '../query/query-cache-persistence';
import { StaticDIProvider } from './di-context';
import { QueryProvider } from './query-provider';

function createDevice() {
  const file = createMemorySyncStorage();
  createQueryCacheStorage(file).setOwner('user-1');
  const syncStorage = createMemoryObservableSyncStorage();
  const httpClient = createHttpClientStub();
  const appLifecycle = createAppLifecycleGatewayStub();

  const open = async (deviceLanguage = 'ko') => {
    const cacheStorage = createQueryCacheStorage(file);
    const di = createTestDi({
      ports: { syncStorage, appLifecycle, httpClient, queryCacheStorage: cacheStorage },
    });
    const view = await renderHook(
      () => {
        const [draft, setDraft] = useState('');
        const { setLanguageMode } = useLanguage();
        const { data: weather } = useQuery(useGetWeatherReportQueryOptions());
        return { draft, setDraft, setLanguageMode, weather };
      },
      {
        wrapper: ({ children }: PropsWithChildren) => (
          <LanguageProvider syncStorage={syncStorage} useDeviceLanguage={() => deviceLanguage}>
            <QueryProvider
              client={di.queryClient}
              cacheStorage={cacheStorage}
              appLifecycle={appLifecycle}
            >
              <StaticDIProvider container={di}>{children}</StaticDIProvider>
            </QueryProvider>
          </LanguageProvider>
        ),
      },
    );
    await act(() => jest.advanceTimersByTimeAsync(0));
    return { view, client: di.queryClient, cacheStorage, sessionCleanup: di.sessionCleanupService };
  };

  return { open, httpClient, appLifecycle };
}

function createReport(serviceName: string) {
  const report = createWeatherReportDto();
  return ok({ ...report, attribution: { ...report.attribution, serviceName } });
}

describe('QueryProvider', () => {
  setupFakeTimersPerTest();

  afterEach(async () => {
    onlineManager.setOnline(true);
    focusManager.setFocused(undefined);
    await i18n.changeLanguage('ko');
  });

  it('언어를 바꿔도 초안이 남고 이전 요청이 늦게 끝나도 오프라인에서 새 언어의 날씨를 복원한다', async () => {
    // Given
    const { open, httpClient, appLifecycle } = createDevice();
    const late = Promise.withResolvers<ReturnType<typeof createReport>>();
    httpClient.get
      .mockResolvedValueOnce(createReport('한국어 날씨'))
      .mockReturnValueOnce(late.promise)
      .mockImplementation(async () => createReport(i18n.language));
    const { client, view } = await open();
    expect(view.result.current.weather?.attribution.serviceName).toBe('한국어 날씨');
    await act(async () => view.result.current.setDraft('작성 중'));
    const pending = client.refetchQueries({ queryKey: WEATHER_QUERY_KEYS.reports() });
    const signal = httpClient.get.mock.calls.at(-1)?.[1]?.signal;

    // When
    await act(async () => view.result.current.setLanguageMode('en'));
    const draft = view.result.current.draft;
    late.resolve(createReport('늦게 도착한 한국어 날씨'));
    await pending;
    await act(() => jest.advanceTimersByTimeAsync(0));
    appLifecycle.emit('background');
    await act(() => jest.advanceTimersByTimeAsync(5 * SECOND_MS));
    await view.unmount();
    onlineManager.setOnline(false);
    const restarted = await open();

    // Then
    expect(draft).toBe('작성 중');
    expect(signal?.aborted).toBe(true);
    expect(restarted.view.result.current.weather?.attribution.serviceName).toBe('en');
    expect(restarted.cacheStorage.readSnapshot()).not.toContain('한국어 날씨');
    expect(httpClient.get).toHaveBeenCalledTimes(3);
  });

  it('오프라인에서 언어를 바꾸고 바로 종료해도 이전 날씨와 알림 문구를 비우고 설정은 유지한다', async () => {
    // Given
    const { open, httpClient } = createDevice();
    httpClient.get.mockResolvedValue(createReport('한국어 날씨'));
    const { view, client } = await open();
    const inbox = NOTIFICATION_QUERY_KEYS.list({ limit: 20 });
    client.setQueryData(inbox, {
      pages: [{ items: [createNotification()], nextCursor: null }],
      pageParams: [undefined],
    });
    const queryKey = PREFERENCE_QUERY_KEYS.current();
    const preference = createPreference();
    client.getQueryCache().build(client, { queryKey, ...PERSISTED_QUERY_OPTIONS });
    client.setQueryData(queryKey, preference);
    onlineManager.setOnline(false);

    // When
    await act(async () => view.result.current.setLanguageMode('en'));
    await view.unmount();
    const restarted = await open();

    // Then
    expect(client.getQueryData(inbox)).toBeUndefined();
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
    expect(restarted.client.getQueryData(queryKey)).toEqual(preference);
    expect(restarted.view.result.current.weather).toBeUndefined();
    expect(restarted.cacheStorage.readSnapshot()).not.toContain('한국어 날씨');
  });

  it('앱이 꺼진 동안 기기 언어가 바뀌면 이전 날씨만 버리고 설정은 오프라인에서 복원한다', async () => {
    // Given
    const { open, httpClient, appLifecycle } = createDevice();
    httpClient.get.mockResolvedValue(createReport('한국어 날씨'));
    const { view, client, cacheStorage } = await open();
    const queryKey = PREFERENCE_QUERY_KEYS.current();
    const preference = createPreference();
    client.getQueryCache().build(client, { queryKey, ...PERSISTED_QUERY_OPTIONS });
    client.setQueryData(queryKey, preference);
    appLifecycle.emit('background');
    expect(cacheStorage.readSnapshot()).toContain('한국어 날씨');
    await view.unmount();

    // When
    onlineManager.setOnline(false);
    const restarted = await open('en');

    // Then
    expect(restarted.client.getQueryData(queryKey)).toEqual(preference);
    expect(restarted.view.result.current.weather).toBeUndefined();
    expect(
      restarted.client.getQueryData(
        WEATHER_QUERY_KEYS.report({ language: 'ko', locationRevision: 0 }),
      ),
    ).toBeUndefined();
  });

  it('언어 전환 뒤 새로 받은 날씨의 저장이 밀려도 다음 계정에 쓰지 않는다', async () => {
    // Given
    const { open, httpClient, appLifecycle } = createDevice();
    httpClient.get.mockImplementation(async () => createReport(i18n.language));
    const { view, cacheStorage, sessionCleanup } = await open();
    await act(async () => view.result.current.setLanguageMode('en'));
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(view.result.current.weather?.attribution.serviceName).toBe('en');

    // When
    sessionCleanup.afterSessionEnded();
    cacheStorage.setOwner('user-2');
    appLifecycle.emit('background');
    await act(() => jest.advanceTimersByTimeAsync(5 * SECOND_MS));

    // Then
    expect(cacheStorage.readSnapshot()).toBeNull();
  });
});
