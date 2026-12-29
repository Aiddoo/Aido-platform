import type { AppLifecycleGateway } from '@src/core/ports/app-lifecycle-gateway';
import { resetNotificationLists } from '@src/features/notification/queries/notification-cache';
import { removeWeatherReportsInOtherLanguages } from '@src/features/weather/queries/weather-cache';
import { i18n } from '@src/shared/i18n';
import { getAppBundleId } from '@src/shared/infra/application/app-bundle';
import { toResolvedLanguage } from '@src/shared/preferences/language.preference';
import { focusManager, type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { type PropsWithChildren, useEffect, useState } from 'react';

import { PERSISTED_QUERY_SCHEMAS } from '../query/persisted-query-schemas';
import {
  createQueryCacheBuster,
  createQueryPersistOptions,
  type QueryCacheStorage,
} from '../query/query-cache-persistence';

// OTA 업데이트도 모델 모양을 바꿀 수 있어 번들 id까지 버전에 넣는다
const buster = createQueryCacheBuster(getAppBundleId());

function reconcileRestoredQueries(client: QueryClient) {
  removeWeatherReportsInOtherLanguages(client, toResolvedLanguage(i18n.language));
  // 서버에 닿지 못한 낙관적 변경은 화면이 붙을 때 확인해 복원이 네트워크를 기다리지 않게 한다.
  return client.invalidateQueries({ refetchType: 'none' });
}

interface QueryProviderProps extends PropsWithChildren {
  /** 프로세스에 하나인 조회 캐시(`composition-root`) */
  client: QueryClient;
  /** 암호화 저장소를 열지 못하면 `null`. 이때는 캐시를 기기에 남기지 않는다 */
  cacheStorage: QueryCacheStorage | null;
  appLifecycle: AppLifecycleGateway;
}

export function QueryProvider({
  children,
  client,
  cacheStorage,
  appLifecycle,
}: QueryProviderProps) {
  const [persistOptions] = useState(() =>
    cacheStorage == null
      ? null
      : createQueryPersistOptions({
          storage: cacheStorage,
          buster,
          schemas: PERSISTED_QUERY_SCHEMAS,
        }),
  );

  // RN에는 `visibilitychange`가 없어 앱 상태를 `focusManager`에 잇는다. iOS의 `inactive`(제어 센터, 시스템 창, 링크로 열리는
  // 순간)는 화면이 보이는 채라 끊지 않는다. 끊으면 재시도가 멈춰 불러오는 중에 머문다
  useEffect(() => {
    focusManager.setEventListener((handleFocus) =>
      appLifecycle.subscribe((state) => handleFocus(state !== 'background')),
    );
    return () => focusManager.setEventListener(() => undefined);
  }, [appLifecycle]);

  // 뒤에 간 앱은 곧 멈추거나 꺼질 수 있어 미뤄 둔 캐시 저장을 바로 쓴다
  useEffect(() => {
    if (persistOptions == null) {
      return;
    }
    const unsubscribe = appLifecycle.subscribe((state) => {
      if (state === 'background') {
        persistOptions.flush();
      }
    });
    return () => {
      unsubscribe();
      persistOptions.cancel();
    };
  }, [appLifecycle, persistOptions]);

  useEffect(() => {
    let currentLanguage = toResolvedLanguage(i18n.language);
    const handleLanguageChanged = (language: string) => {
      const nextLanguage = toResolvedLanguage(language);
      if (nextLanguage === currentLanguage) {
        return;
      }
      currentLanguage = nextLanguage;
      removeWeatherReportsInOtherLanguages(client, nextLanguage);
      // 알림함은 기기에 저장하지 않고 같은 키로 새 언어의 문구를 다시 받는다.
      resetNotificationLists(client);
      // TanStack은 조회를 제거한 즉시 새 저장본을 예약하므로 이전 언어의 예약을 덮은 뒤 쓴다.
      persistOptions?.flush();
    };

    i18n.on('languageChanged', handleLanguageChanged);
    return () => i18n.off('languageChanged', handleLanguageChanged);
  }, [client, persistOptions]);

  if (persistOptions == null) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={persistOptions}
      onSuccess={() => reconcileRestoredQueries(client)}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
