import type { SyncStorage } from '@src/core/ports/sync-storage';

/** 키별 변경 알림을 주는 동기 저장소. 화면이 저장 값을 구독하는 데 쓴다. */
export interface ObservableSyncStorage extends SyncStorage {
  subscribe(key: string, listener: () => void): () => void;
}
