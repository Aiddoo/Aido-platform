import type { ObservableSyncStorage } from '@src/core/ports/observable-sync-storage';
import { createMMKV, type MMKV } from 'react-native-mmkv';

import { createMmkvSyncStorage } from './create-mmkv-sync-storage';

let mmkv: MMKV | null = null;

function getMmkv() {
  return (mmkv ??= createMMKV({ id: 'widget-storage' }));
}

export const widgetStorage: ObservableSyncStorage = createMmkvSyncStorage(getMmkv);
