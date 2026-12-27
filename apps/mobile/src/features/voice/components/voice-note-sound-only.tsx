import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTranslation } from '@src/shared/i18n';
import { Result, VStack, MemoIllustration } from '@src/shared/ui';
import { Stack } from 'expo-router';

import { useCurrentVoiceNotePlayer } from '../hooks/use-current-voice-note-player';
import { VoiceNotePlayerBar } from './voice-note-result/voice-note-player-bar';
import { VoiceNoteTitle } from './voice-note-title';
import { VoiceNoteToolbar } from './voice-note-toolbar';

/** 글자로 옮긴 말이 없는 녹음. 다시 들을 수만 있고 정리할 것이 없다 */
export function VoiceNoteSoundOnly() {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const { player, sound } = useCurrentVoiceNotePlayer(accountId);

  return (
    <VStack flex={1} gap={12}>
      <Stack.Screen options={{ title: '' }} />
      <VoiceNoteToolbar />
      <VoiceNoteTitle />
      <VoiceNotePlayerBar player={player} sound={sound} />
      <Result
        icon={<MemoIllustration size="block" />}
        placement="inline"
        title={t('digest.soundOnly')}
        testID="voice-note-sound-only"
      />
    </VStack>
  );
}
