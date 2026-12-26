import { useTranslation } from '@src/shared/i18n';
import { Button } from '@src/shared/ui';

import { useLeaveVoiceNote } from '../hooks/use-leave-voice-note';

/** 정리하지 않고 떠난다. 녹음은 목록에 "정리 전"으로 남는다 */
export function VoiceNoteLaterButton() {
  const { t } = useTranslation('voiceNote');
  const leave = useLeaveVoiceNote(t('digest.keptForLater'));

  return (
    <Button variant="tertiary" onPress={leave} testID="voice-note-later">
      {t('digest.later')}
    </Button>
  );
}
