import { useVoiceNoteStorageService } from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';

import type { VoiceNote } from '../domains/voice-note.model';
import { useConfirmSoundRemoval } from './use-confirm-sound-removal';

/** 확인을 받고 글자와 요약은 남긴 채 소리만 지운다 */
export function useRemoveVoiceNoteSound(): (note: VoiceNote) => Promise<void> {
  const { t } = useTranslation('voiceNote');
  const { trackEvent } = useTrack();
  const storage = useVoiceNoteStorageService();
  const accountId = useSuspenseMyAccountId();
  const confirmRemoval = useConfirmSoundRemoval();

  return async ({ draftId }) => {
    if (await confirmRemoval(t('list.removeSoundTitle'))) {
      storage.removeRecordings(accountId, draftId);
      trackEvent('settings_changed', { setting: 'voice_storage', value: 'remove_one' });
    }
  };
}
