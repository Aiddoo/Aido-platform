import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import type { VoiceCaptureMode } from '@src/shared/analytics/schemas/voice-analytics-payload.schema';
import { useEffect, useEffectEvent, useRef } from 'react';

import { useEnsureMicrophonePermission } from './use-ensure-microphone-permission';
import { useRecognitionLanguage } from './use-recognition-language';

interface UseListeningLanguageOptions {
  mode: VoiceCaptureMode;
  onChange: (locale: SpeechLocale) => Promise<void>;
  onFailure: (error: unknown) => void;
}

/** 언어마다 필요한 권한이 다르다. 권한과 기기 확인이 모두 끝날 때까지 같은 요청이면 선택을 저장한다 */
export function useListeningLanguage({ mode, onChange, onFailure }: UseListeningLanguageOptions) {
  const [locale, setLocale] = useRecognitionLanguage();
  const ensureMicrophonePermission = useEnsureMicrophonePermission();
  const previousLocaleRef = useRef<SpeechLocale | null>(null);
  const pendingPermissionRef = useRef<Promise<boolean> | null>(null);

  const settle = () => {
    pendingPermissionRef.current = null;
    previousLocaleRef.current = null;
  };

  const settleOnUnmount = useEffectEvent(settle);
  useEffect(() => () => settleOnUnmount(), []);

  const change = (nextLocale: SpeechLocale) => {
    const permission = ensureMicrophonePermission(mode, nextLocale);
    pendingPermissionRef.current = permission;
    permission
      .then(async (isGranted) => {
        if (!isGranted || pendingPermissionRef.current !== permission) {
          return;
        }
        previousLocaleRef.current = locale;
        await onChange(nextLocale);
        if (pendingPermissionRef.current === permission) {
          setLocale(nextLocale);
        }
      })
      .catch((error: unknown) => {
        if (pendingPermissionRef.current === permission) {
          previousLocaleRef.current = null;
          onFailure(error);
        }
      })
      .finally(() => {
        if (pendingPermissionRef.current === permission) {
          pendingPermissionRef.current = null;
        }
      });
  };

  const restore = () => {
    const previousLocale = previousLocaleRef.current;
    settle();
    if (previousLocale != null) {
      setLocale(previousLocale);
    }
    return previousLocale;
  };

  return [locale, { change, restore, settle }] as const;
}
