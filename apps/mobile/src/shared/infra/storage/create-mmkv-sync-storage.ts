import type { ObservableSyncStorage } from '@src/core/ports/observable-sync-storage';
import type { EnumerableSyncStorage } from '@src/core/ports/sync-storage';
import type { MMKV } from 'react-native-mmkv';

/** MMKV 인스턴스 하나를 동기 저장소 포트로 감싼다. 인스턴스는 처음 쓸 때 연다 */
export function createMmkvSyncStorage(
  getMmkv: () => MMKV,
): ObservableSyncStorage & Pick<EnumerableSyncStorage, 'keys'> {
  return {
    get: (key) => getMmkv().getString(key),
    set: (key, value) => getMmkv().set(key, value),
    remove: (key) => getMmkv().remove(key),
    keys: () => getMmkv().getAllKeys(),
    subscribe: (key, listener) => {
      const subscription = getMmkv().addOnValueChangedListener((changedKey) => {
        if (changedKey === key) {
          listener();
        }
      });
      return () => subscription.remove();
    },
  };
}
