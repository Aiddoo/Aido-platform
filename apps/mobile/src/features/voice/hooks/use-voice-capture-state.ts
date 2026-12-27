import { useSyncExternalStore } from 'react';

import type { VoiceCaptureState } from '../domains/voice-capture.model';
import type { VoiceCaptureStore } from '../stores/voice-capture.store';

/** 듣기 상태에서 고른 값만 구독한다. 상태 이름을 고르면 조각 글자가 와도 다시 그리지 않는다 */
export function useVoiceCaptureState<TSelected>(
  store: Pick<VoiceCaptureStore, 'getSnapshot' | 'subscribe'>,
  select: (state: VoiceCaptureState) => TSelected,
): TSelected {
  return useSyncExternalStore(store.subscribe, () => select(store.getSnapshot()));
}
