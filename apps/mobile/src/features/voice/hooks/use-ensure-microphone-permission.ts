import { useSpeechRecognizer } from '@src/bootstrap/providers/di-context';
import type {
  MissingSpeechPermission,
  SpeechLocale,
  SpeechMode,
} from '@src/core/ports/speech-recognizer';
import { useTrack } from '@src/shared/analytics';
import { t } from '@src/shared/i18n';
import { useConfirmBottomSheet } from '@src/shared/ui';
import { useAppToast } from '@src/shared/ui';
import { getOsPermissionAccess } from '@src/shared/utils/get-os-permission-access';
import { match } from 'ts-pattern';

import { useOpenSpeechSettings } from './use-open-speech-settings';

function getPermissionCopy(missing: MissingSpeechPermission) {
  return match(missing)
    .with('microphone', () => ({
      title: t('common:permissions.microphone.title'),
      message: t('common:permissions.microphone.message'),
      messageMac: t('common:permissions.microphone.messageMac'),
      denied: t('common:permissions.microphone.denied'),
    }))
    .with('speech-recognition', () => ({
      title: t('common:permissions.speechRecognition.title'),
      message: t('common:permissions.speechRecognition.message'),
      messageMac: t('common:permissions.speechRecognition.messageMac'),
      denied: t('common:permissions.speechRecognition.denied'),
    }))
    .with('both', () => ({
      title: t('common:permissions.microphoneAndSpeechRecognition.title'),
      message: t('common:permissions.microphoneAndSpeechRecognition.message'),
      messageMac: t('common:permissions.microphoneAndSpeechRecognition.messageMac'),
      denied: t('common:permissions.microphoneAndSpeechRecognition.denied'),
    }))
    .exhaustive();
}

export function useEnsureMicrophonePermission() {
  const speechRecognizer = useSpeechRecognizer();
  const { trackEvent } = useTrack();
  const toast = useAppToast();
  const confirmBottomSheet = useConfirmBottomSheet();
  const speechSettings = useOpenSpeechSettings();

  return async (mode: SpeechMode, locale: SpeechLocale) => {
    const current = await speechRecognizer.getPermission(mode, locale);
    const shouldRequest = getOsPermissionAccess(current) === 'ask';
    const permission = shouldRequest
      ? await speechRecognizer.requestPermission(mode, locale)
      : current;
    // 받아쓰기는 음성 이벤트를 보내지 않는다
    if (shouldRequest && mode !== 'dictation') {
      trackEvent('voice_permission_requested', {
        mode,
        status: permission.status === 'granted' ? 'granted' : 'denied',
      });
    }

    if (permission.status === 'granted') {
      return true;
    }
    const copy = getPermissionCopy(permission.missing);
    if (getOsPermissionAccess(permission) === 'ask') {
      toast.error(copy.denied);
      return false;
    }
    if (!speechSettings.canOpen) {
      await confirmBottomSheet.openAsync({
        title: copy.title,
        description: copy.messageMac,
        confirmLabel: t('common:actions.confirm'),
      });
      return false;
    }
    const shouldOpenSettings = await confirmBottomSheet.openAsync({
      title: copy.title,
      description: copy.message,
      cancelLabel: t('common:actions.cancel'),
      confirmLabel: t('common:permissions.openSettings'),
    });
    if (shouldOpenSettings) {
      await speechSettings.open();
    }
    return false;
  };
}
