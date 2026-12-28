import { createEventChannel } from '@src/core/events/event-channel';

import type { VoiceCaptureProgress } from '../domains/voice-capture-progress.model';
import {
  createVoiceCaptureState,
  type VoiceCaptureEvent,
  VoiceCapturePolicy,
  type VoiceCaptureState,
} from '../domains/voice-capture.model';

interface VoiceCaptureTransition {
  previous: VoiceCaptureState;
  next: VoiceCaptureState;
}

export interface VoiceCaptureStore {
  /** 인식기 이벤트와 타이머는 렌더를 기다리지 않고 방금 바뀐 상태를 읽는다 */
  getSnapshot: () => VoiceCaptureState;
  getProgress: () => VoiceCaptureProgress;
  subscribe: (listener: () => void) => () => void;
  /** 바뀌지 않았으면 `previous`와 `next`가 같은 객체이고 구독자에게 알리지 않는다 */
  dispatch: (event: VoiceCaptureEvent) => VoiceCaptureTransition;
}

/** 듣기 한 번의 상태 기계. 화면마다 하나이고, 화면은 필요한 값만 골라 읽는다(`useVoiceCaptureState`) */
export function createVoiceCaptureStore(): VoiceCaptureStore {
  let state = createVoiceCaptureState();
  let progress: VoiceCaptureProgress = state;
  const changed = createEventChannel('voice-capture');

  return {
    getSnapshot: () => state,
    getProgress: () => progress,
    subscribe: (listener) => changed.subscribe(listener),
    dispatch: (event) => {
      const previous = state;
      state = VoiceCapturePolicy.reduceVoiceCapture(previous, event);
      if (state !== previous) {
        if (previous.status !== 'listening' || state.status !== 'listening') {
          progress = state;
        }
        changed.emit();
      }
      return { previous, next: state };
    },
  };
}
