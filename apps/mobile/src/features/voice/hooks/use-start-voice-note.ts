import type { VoiceCaptureEntry } from '../constants/voice.events';
import { useRecognitionLanguage } from './use-recognition-language';
import { useVoiceCaptureReadiness } from './use-voice-capture-readiness';

interface StartVoiceNoteOptions {
  entry: Extract<VoiceCaptureEntry, 'quick_voice_upgrade'>;
  onSubscribe: () => void;
  /** 한도·동의·마이크 권한을 모두 통과했다 */
  onReadyToRecord: () => void;
}

export function useStartVoiceNote() {
  const ensureReady = useVoiceCaptureReadiness({
    feature: 'VOICE_NOTE',
    surface: 'voice_note',
    mode: 'note',
  });
  const [locale] = useRecognitionLanguage();

  return async ({ entry, onSubscribe, onReadyToRecord }: StartVoiceNoteOptions) => {
    const { isReady } = await ensureReady({ locale, entry, onSubscribe });
    if (isReady) {
      onReadyToRecord();
    }
  };
}
