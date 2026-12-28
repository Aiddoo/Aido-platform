import type { VoiceCaptureProgress } from '../domains/voice-capture-progress.model';
import { VoiceCapturePolicy, type VoicePauseCause } from '../domains/voice-capture.model';

/** 녹음 화면 아래에 무엇을 둘지. 듣거나 잠깐 멈췄으면 버튼 셋, 그 밖은 까닭과 다음 할 일을 적은 쪽지다 */
export type RecorderStep =
  | { type: 'listening'; canPress: boolean }
  | { type: 'paused'; cause: Exclude<VoicePauseCause, 'storage-full'>; hasHeard: boolean }
  /** 지금 요금제로는 더 들을 시간이 없다 */
  | { type: 'limit'; hasHeard: boolean }
  /** `isSaved`가 false면 들은 글자가 화면에만 있다 */
  | { type: 'storage-full'; isSaved: boolean }
  | { type: 'permission-off'; hasHeard: boolean }
  | { type: 'failed'; hasHeard: boolean; canResume: boolean };

export function getRecorderStep(
  state: VoiceCaptureProgress,
  {
    limitMs,
    isUnsaved,
    hasContent,
  }: { limitMs: number | null; isUnsaved: boolean; hasContent: boolean },
): RecorderStep {
  // 끝내다 저장하지 못하면 글자를 든 채(`captured`) 기다린다. 상태보다 먼저 본다
  if (isUnsaved) {
    return { type: 'storage-full', isSaved: false };
  }
  if (state.status !== 'paused' && state.status !== 'failed') {
    return { type: 'listening', canPress: state.status === 'listening' };
  }
  const hasHeard = hasContent || VoiceCapturePolicy.canFinish(state);
  const canResume = VoiceCapturePolicy.canResumeWithinLimit(state, limitMs);
  if (VoiceCapturePolicy.isBlockedByPermission(state)) {
    return { type: 'permission-off', hasHeard };
  }
  if (state.status === 'failed') {
    return { type: 'failed', hasHeard, canResume };
  }
  if (state.cause === 'storage-full') {
    return { type: 'storage-full', isSaved: true };
  }
  return canResume ? { type: 'paused', cause: state.cause, hasHeard } : { type: 'limit', hasHeard };
}
