import ShareIcon from '@assets/toolbar-icons/share.png';
import TrashIcon from '@assets/toolbar-icons/trash.png';
import { useSystemShare } from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useCopyToClipboardWithFeedback } from '@src/shared/hooks/use-copy-to-clipboard-with-feedback';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { STACK_MORE_ICON } from '@src/shared/ui';
import { Stack } from 'expo-router';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { VoiceNotePolicy } from '../domains/voice-note.model';
import { useCurrentVoiceNote } from '../hooks/use-current-voice-note';
import { useDeleteVoiceNote } from '../hooks/use-delete-voice-note';
import { useRemoveVoiceNoteSound } from '../hooks/use-remove-voice-note-sound';

const VOICE_NOTE_TOOLBAR_ICON = {
  share: process.env.EXPO_OS === 'ios' ? 'square.and.arrow.up' : ShareIcon,
  copy: process.env.EXPO_OS === 'ios' ? 'doc.on.doc' : undefined,
  removeSound: process.env.EXPO_OS === 'ios' ? 'speaker.slash' : undefined,
  delete: process.env.EXPO_OS === 'ios' ? 'trash' : TrashIcon,
} as const;

/** 녹음 화면 오른쪽 위의 "더 보기". 공유와 복사는 정리한 녹음에만 있다 */
export function VoiceNoteToolbar() {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const digestText = VoiceNotePolicy.findDigestText(note);
  const exportDigest = useExportVoiceNoteDigest();
  const removeSound = useRemoveVoiceNoteSound();
  const deleteVoiceNote = useDeleteVoiceNote();
  const closeScreen = useGoBack({ fallbackHref: '/feed' });

  const handleDeletePress = async () => {
    if (await deleteVoiceNote(note)) {
      closeScreen();
    }
  };

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu icon={STACK_MORE_ICON} accessibilityLabel={t('result.more')}>
        {digestText != null && (
          <Stack.Toolbar.MenuAction
            icon={VOICE_NOTE_TOOLBAR_ICON.share}
            onPress={() => exportDigest.share(digestText)}
          >
            {t('result.share')}
          </Stack.Toolbar.MenuAction>
        )}
        {digestText != null && (
          <Stack.Toolbar.MenuAction
            icon={VOICE_NOTE_TOOLBAR_ICON.copy}
            onPress={() => exportDigest.copy(digestText)}
          >
            {t('result.copy')}
          </Stack.Toolbar.MenuAction>
        )}
        {VoiceNotePolicy.canRemoveSound(note) && (
          <Stack.Toolbar.MenuAction
            icon={VOICE_NOTE_TOOLBAR_ICON.removeSound}
            onPress={() => removeSound(note)}
          >
            {t('list.removeSound')}
          </Stack.Toolbar.MenuAction>
        )}
        <Stack.Toolbar.MenuAction
          icon={VOICE_NOTE_TOOLBAR_ICON.delete}
          destructive
          onPress={handleDeletePress}
        >
          {t('result.delete')}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}

function useExportVoiceNoteDigest() {
  const { t } = useTranslation('voiceNote');
  const systemShare = useSystemShare();
  const copyToClipboard = useCopyToClipboardWithFeedback();

  const copy = (text: string) =>
    copyToClipboard(text, {
      successMessage: t('result.copied'),
      failureMessage: t('result.copyFailed'),
      failureLogEvent: VOICE_LOG_EVENT.NOTE_COPY_FAILED,
    });

  const share = useSingleTap(async (text: string) => {
    try {
      await systemShare.share({ message: text, dialogTitle: t('result.share') });
    } catch {
      // 공유 창을 열지 못한 기기에서도 글을 꺼낼 수 있게 복사한다. 초대 링크 공유와 같다
      await copy(text);
    }
  });

  return { share, copy };
}
