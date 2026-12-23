import { type AppSettings, useOpenAppSettings } from '@src/shared/hooks/use-open-app-settings';
import { t } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';

interface SpeechSettings extends Pick<AppSettings, 'canOpen'> {
  /** 열지 못하면 토스트로 알린다. reject하지 않는다 */
  open: () => Promise<void>;
}

/** 꺼진 마이크·음성 인식을 켜러 간다. 권한 창과 멈춘 녹음 안내가 함께 쓴다 */
export function useOpenSpeechSettings(): SpeechSettings {
  const appSettings = useOpenAppSettings();
  const toast = useAppToast();

  const open = async () => {
    const { isOpened } = await appSettings.open();
    if (!isOpened) {
      toast.error(t('common:permissions.settingsOpenFailed'));
    }
  };

  return { canOpen: appSettings.canOpen, open };
}
