import type { ListeningProgress, VoiceCaptureState } from './voice-capture.model';

// 듣는 중에는 자막만 바뀐다. 멈춘 뒤에는 늦게 도착한 글자도 끝내기 가능 여부에 반영한다.
export type VoiceCaptureProgress =
  | ListeningProgress
  | Exclude<VoiceCaptureState, { status: 'listening' }>;

export const VoiceCaptureProgressPolicy = {
  // 열려 있던 세션이 글자를 넘기지 않고 처음으로 돌아왔다. 넘긴 끝내기는 captured를 거치므로 들은 글자 없이 끝난 것이다
  hasEndedEmpty(
    state: VoiceCaptureProgress,
    { previous }: { previous: VoiceCaptureProgress },
  ): boolean {
    return state.status === 'idle' && previous.status !== 'idle' && previous.status !== 'captured';
  },

  getElapsedMs(state: VoiceCaptureProgress, now: number): number {
    return state.status === 'listening'
      ? state.elapsedMs + Math.max(0, now - state.listeningSince)
      : state.elapsedMs;
  },

  isWrappingUp(state: VoiceCaptureProgress): boolean {
    return state.status === 'finalizing' || state.status === 'captured';
  },
};
