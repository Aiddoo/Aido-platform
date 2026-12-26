import { useVoiceNoteStorageService } from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import { useConfirmBottomSheet } from '@src/shared/ui';

import { type VoiceNote, VoiceNotePolicy } from '../domains/voice-note.model';

/** 확인을 받고 기기에서 녹음(글자·요약·소리)을 지운다. 지웠으면 true다 */
export function useDeleteVoiceNote(): (note: VoiceNote) => Promise<boolean> {
  const { t } = useTranslation(['voiceNote', 'common']);
  const { trackEvent } = useTrack();
  const accountId = useSuspenseMyAccountId();
  const storage = useVoiceNoteStorageService();
  const confirmBottomSheet = useConfirmBottomSheet();

  return async (note) => {
    const isConfirmed = await confirmBottomSheet.openAsync({
      title: t('result.deleteTitle'),
      description: t('result.deleteDescription'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
    });
    if (!isConfirmed) {
      return false;
    }
    trackEvent('voice_note_deleted', { is_digested: VoiceNotePolicy.isDigested(note) });
    storage.discard(accountId, note.draftId);
    return true;
  };
}
