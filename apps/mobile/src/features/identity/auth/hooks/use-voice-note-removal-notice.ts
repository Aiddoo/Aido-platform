import { useSessionCleanupService } from '@src/bootstrap/providers/di-context';
import { useTranslation } from '@src/shared/i18n';

/** 로그아웃·탈퇴를 묻는 창에 더할 한 줄. 이 휴대폰에 녹음이 없으면 잃을 것도 없어 null이다 */
export function useVoiceNoteRemovalNotice() {
  const { t } = useTranslation('user');
  const sessionCleanupService = useSessionCleanupService();

  return (accountId: string | null): string | null =>
    accountId != null && sessionCleanupService.willRemoveVoiceNotes(accountId)
      ? t('voiceNoteRemovalNotice')
      : null;
}
