import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  H4,
  ListRow,
  MicIcon,
  type DuotoneIcon,
  TrashIcon,
  useOpenSheet,
  VStack,
} from '@src/shared/ui';

import { type VoiceNote, VoiceNotePolicy } from '../domains/voice-note.model';
import { useDeleteVoiceNote } from './use-delete-voice-note';
import { useRemoveVoiceNoteSound } from './use-remove-voice-note-sound';

const ACTION_ICON_SIZE = 21;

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
    <VStack gap={8}>
      <H4 numberOfLines={1} className="px-2">
        {VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle')}
      </H4>
      <VStack>
        {VoiceNotePolicy.canRemoveSound(note) && (
          <VoiceNoteMenuItem
            Icon={MicIcon}
            label={t('list.removeSound')}
            onPress={onRemoveSound}
            testID="voice-storage-remove"
          />
        )}
        <VoiceNoteMenuItem
          Icon={TrashIcon}
          label={t('result.delete')}
          isDanger
          onPress={onDelete}
          testID="voice-note-delete"
        />
      </VStack>
    </VStack>
  );
}

interface VoiceNoteMenuItemProps {
  Icon: DuotoneIcon;
  label: string;
  isDanger?: boolean;
  onPress: () => void;
  testID: string;
}

function VoiceNoteMenuItem({
  Icon,
  label,
  isDanger = false,
  onPress,
  testID,
}: VoiceNoteMenuItemProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ACTION_ICON_SIZE);

  return (
    <ListRow
      onPress={onPress}
      horizontalPadding="medium"
      className="min-h-13"
      testID={testID}
      left={
        <Icon
          width={iconSize}
          height={iconSize}
          {...(isDanger
            ? {
                colorClassName: 'text-danger-soft-foreground',
                faceColorClassName: 'text-danger/20',
              }
            : { colorClassName: 'text-foreground' })}
        />
      }
      contents={
        <ListRow.Texts
          type="1RowTypeA"
          top={label}
          topProps={{ weight: 'semibold', color: isDanger ? 'danger' : 'default' }}
        />
      }
    />
  );
}
