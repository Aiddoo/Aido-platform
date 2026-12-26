import type { KeyValueStorage } from '@src/core/ports/key-value-storage';
import { getErrorMessage, isKeychainLockedError, reportUnexpectedError } from '@src/shared/errors';
import type { EncryptedStorageBootstrap } from '@src/shared/infra/storage/encrypted-draft-storage';
import { readStoredValue, removeStoredValue } from '@src/shared/storage/define-stored-value';
import type { QueryClient } from '@tanstack/react-query';

import { QUERY_CACHE_LOG_EVENT } from '../query/query-cache-log-events';
import { createQueryCacheStorage } from '../query/query-cache-persistence';
import { pendingStorageCleanupStoredValue } from '../schemas/pending-storage-cleanup-storage.schema';
import type { AppContainerPorts } from './create-app-container';
import type { DevicePorts } from './create-device-ports';

interface CompositionRootPorts {
  createDevicePorts: () => DevicePorts;
  /** 실패해도 reject하지 않고 `failure`를 돌려준다. `discarded`는 지난 실행에서 끝난 세션의 값이라 열기 전에 지운다 */
  openEncryptedStorage: (
    secureStorage: KeyValueStorage,
    discarded: { queryCache: boolean; drafts: boolean } | null,
  ) => Promise<EncryptedStorageBootstrap>;
  createQueryClient: () => QueryClient;
}

export interface CompositionRoot {
  /** 이미 연 포트. 아직 열지 않았거나 저장소를 열지 못했으면 null */
  getOpenedPorts(): AppContainerPorts | null;
  openPorts(): Promise<AppContainerPorts>;
}

/** 저장소는 연 결과만 기억해 열지 못했으면 다음 `openPorts`(루트 "다시 시도")가 다시 연다 */
export function createCompositionRoot({
  createDevicePorts,
  openEncryptedStorage,
  createQueryClient,
}: CompositionRootPorts): CompositionRoot {
  let devicePorts: DevicePorts | null = null;
  let queryClient: QueryClient | null = null;
  let openedPorts: AppContainerPorts | null = null;
  let opening: Promise<AppContainerPorts> | null = null;
  let hasReportedStorageFailure = false;

  const reportStorageFailure = (failure: unknown, { logger, errorReporter }: DevicePorts) => {
    // 이번 실행은 초안·조회 캐시를 기기에 남기지 않는다. 앱은 서버 값만으로 동작한다
    logger.warn(QUERY_CACHE_LOG_EVENT.ENCRYPTED_STORAGE_UNAVAILABLE, {
      error: getErrorMessage(failure),
    });
    // 키체인 잠김은 예상된 상태라 올리지 않고, 다시 열어 또 실패한 것은 같은 원인이라 한 번만 올린다
    if (hasReportedStorageFailure || isKeychainLockedError(failure)) {
      return;
    }
    hasReportedStorageFailure = true;
    reportUnexpectedError(errorReporter, failure, 'draft');
  };

  const open = async (): Promise<AppContainerPorts> => {
    devicePorts ??= createDevicePorts();
    queryClient ??= createQueryClient();
    const pendingCleanup = readStoredValue(
      devicePorts.syncStorage,
      pendingStorageCleanupStoredValue,
    );
    // 테마는 첫 렌더에서 아이콘 상태를 봐야 한다. 저장소를 여는 동안 함께 물어 스플래시를 늘리지 않는다
    const [storage] = await Promise.all([
      openEncryptedStorage(devicePorts.storage, pendingCleanup),
      devicePorts.appIcon.loadMainActivityState(),
    ]);
    const ports: AppContainerPorts = {
      ...devicePorts,
      draftStorage: storage.draftStorage,
      queryCacheStorage:
        storage.queryCacheStorage == null
          ? null
          : createQueryCacheStorage(storage.queryCacheStorage),
      queryClient,
    };
    if (storage.failure == null) {
      removeStoredValue(devicePorts.syncStorage, pendingStorageCleanupStoredValue);
      openedPorts = ports;
    } else {
      reportStorageFailure(storage.failure, devicePorts);
    }
    return ports;
  };

  return {
    getOpenedPorts: () => openedPorts,
    openPorts: () => {
      if (openedPorts != null) {
        return Promise.resolve(openedPorts);
      }
      // StrictMode가 effect를 두 번 돌려도 키를 한 번만 읽고 만든다
      opening ??= open().finally(() => {
        opening = null;
      });
      return opening;
    },
  };
}
