import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { useTrack } from '@src/shared/analytics';
import type { VoiceNoteEntry } from '@src/shared/analytics/schemas/voice-analytics-payload.schema';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useIsUnmountedRef } from '@src/shared/hooks/use-is-unmounted-ref';
import { useQueryClient } from '@tanstack/react-query';

import { useEnsureMicrophonePermission } from './use-ensure-microphone-permission';
import { useRecognitionLanguage } from './use-recognition-language';

interface StartVoiceNoteOptions {
  /** 시작을 누른 곳. 막혀도 누른 것으로 센다 */
  entry: VoiceNoteEntry;
  /** 한도와 마이크 권한을 모두 통과했다 */
  onReadyToRecord: () => void;
}

/** 한도 → 마이크 권한 순서로 묻는다. 녹음만으로는 서버에 보내지 않아 AI 동의는 정리하기를 누를 때 묻는다 */
export function useStartVoiceNote() {
  const dismissKeyboard = useDismissKeyboard();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const gate = useEntitlementGate('VOICE_NOTE', { surface: 'voice_note' });
  const ensureMicrophonePermission = useEnsureMicrophonePermission();
  const [locale] = useRecognitionLanguage();
  const isUnmountedRef = useIsUnmountedRef();

  return async ({ entry, onReadyToRecord }: StartVoiceNoteOptions) => {
    trackEvent('voice_capture_start_tapped', { mode: 'note', entry });
    if (gate.promptIfBlocked()) {
      return;
    }
    // 권한 창이 키보드에 가리지 않게 내린다
    dismissKeyboard();
    const isGranted = await ensureMicrophonePermission('note', locale);
    if (!isGranted || isUnmountedRef.current) {
      return;
    }
    // 다른 기기에서 썼거나 구독이 바뀌었을 수 있다. 녹음하는 동안 받아 정리하기 전에 맞는 횟수를 보인다
    invalidateEntitlements(queryClient);
    onReadyToRecord();
  };
}
