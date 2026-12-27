import { useTranslation } from '@src/shared/i18n';
import {
  SettingsListGroup,
  SoundOffIcon,
  Text,
  TrashIcon,
  useOpenSheet,
  VStack,
} from '@src/shared/ui';

import { type VoiceNote, VoiceNotePolicy } from '../domains/voice-note.model';
import { useDeleteVoiceNote } from './use-delete-voice-note';
import { useRemoveVoiceNoteSound } from './use-remove-voice-note-sound';

/** 녹음 한 줄에서 지울 것을 시트로 고른다. 고르면 시트를 내리고 확인을 받는다 */
export function useOpenVoiceNoteMenu(): (note: VoiceNote) => Promise<void> {
  const openSheet = useOpenSheet();
  const removeSound = useRemoveVoiceNoteSound();
  const deleteVoiceNote = useDeleteVoiceNote();

  return async (note) => {
    const choice = await openSheet<'remove-sound' | 'delete'>((close) => (
      <VoiceNoteMenu
        note={note}
        onRemoveSound={() => close('remove-sound')}
        onDelete={() => close('delete')}
      />
    ));

    if (choice === 'remove-sound') {
      await removeSound(note);
    }
    if (choice === 'delete') {
      await deleteVoiceNote(note);
    }
  };
}

interface VoiceNoteMenuProps {
  note: VoiceNote;
  onRemoveSound: () => void;
  onDelete: () => void;
}

function VoiceNoteMenu({ note, onRemoveSound, onDelete }: VoiceNoteMenuProps) {
  const { t } = useTranslation('voiceNote');

  return (
    <VStack gap={12}>
      <Text size="b1" weight="bold" numberOfLines={1} accessibilityRole="header">
        {VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle')}
      </Text>
      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        {VoiceNotePolicy.canRemoveSound(note) && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={SoundOffIcon} />}
            label={t('list.removeSound')}
            hasArrow={false}
            onPress={onRemoveSound}
            testID="voice-storage-remove"
          />
        )}
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={TrashIcon} tone="danger" />}
          label={t('result.delete')}
          tone="danger"
          hasArrow={false}
          onPress={onDelete}
          testID="voice-note-delete"
        />
      </SettingsListGroup>
    </VStack>
  );
}
