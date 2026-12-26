import { useTranslation } from '@src/shared/i18n';
import { Button } from '@src/shared/ui';

import { useOpenVoiceNotePaywall } from '../hooks/use-open-voice-note-paywall';

export function VoiceNotePremiumButton() {
  const { t } = useTranslation('voiceNote');
  const openPaywall = useOpenVoiceNotePaywall();

  return (
    <Button onPress={openPaywall} testID="voice-note-premium">
      {t('digest.viewPremium')}
    </Button>
  );
}
