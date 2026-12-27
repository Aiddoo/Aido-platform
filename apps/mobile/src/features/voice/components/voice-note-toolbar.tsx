import CheckIcon from '@assets/toolbar-icons/check.png';
import NoteAddIcon from '@assets/toolbar-icons/note-add.png';
import TrashIcon from '@assets/toolbar-icons/trash.png';
import {
  useIdGenerator,
  useVoiceNoteDraftRepository,
  useVoiceNoteStorageService,
} from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useTranslation } from '@src/shared/i18n';
import { STACK_MORE_ICON, useConfirmBottomSheet } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useRef } from 'react';

import { VoiceNotePolicy } from '../domains/voice-note.model';
import { isPlanKeyConflictError } from '../domains/voice.error';
import { useCurrentVoiceNote } from '../hooks/use-current-voice-note';
import { useVoiceNoteDraftId } from '../hooks/use-voice-note-params';
import { useApplyActionPlanMutationOptions } from '../queries/voice.mutations';

const VOICE_NOTE_TOOLBAR_ICON = {
  saveMemo: process.env.EXPO_OS === 'ios' ? 'note.text.badge.plus' : NoteAddIcon,
  memoSaved: process.env.EXPO_OS === 'ios' ? 'checkmark' : CheckIcon,
  delete: process.env.EXPO_OS === 'ios' ? 'trash' : TrashIcon,
} as const;

/** 메모만 저장할 때 넘기는 값. 메모는 카테고리를 쓰지 않아 저장 요청에 실리지 않는다 */
const UNUSED_CATEGORY_ID = 0;

interface VoiceNoteToolbarProps {
  onMemoChanged: () => void;
}

export function VoiceNoteToolbar({ onMemoChanged }: VoiceNoteToolbarProps) {
  const { t } = useTranslation(['voiceNote', 'common']);
  const { trackEvent } = useTrack();
  const accountId = useSuspenseMyAccountId();
  const [draftId] = useVoiceNoteDraftId();
  const note = useCurrentVoiceNote(accountId);
  const storage = useVoiceNoteStorageService();
  const confirmBottomSheet = useConfirmBottomSheet();
  const closeScreen = useGoBack({ fallbackHref: '/memo' });
  const { saveMemo, canSaveMemo, isMemoSaved, isSavingMemo } = useSuspenseVoiceNoteSaveMemo({
    onMemoChanged,
  });
  const saveMemoLabel = isMemoSaved ? t('result.memoSaved') : t('result.saveMemo');

  const handleDelete = async () => {
    const isConfirmed = await confirmBottomSheet.openAsync({
      title: t('result.deleteTitle'),
      description: t('result.deleteDescription'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
    });
    if (isConfirmed) {
      trackEvent('voice_note_deleted', { is_digested: VoiceNotePolicy.isDigested(note) });
      storage.discard(accountId, draftId);
      closeScreen();
    }
  };

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        hidden={!isMemoSaved && !canSaveMemo}
        icon={isMemoSaved ? VOICE_NOTE_TOOLBAR_ICON.memoSaved : VOICE_NOTE_TOOLBAR_ICON.saveMemo}
        accessibilityLabel={saveMemoLabel}
        disabled={isMemoSaved || isSavingMemo}
        onPress={saveMemo}
      >
        {saveMemoLabel}
      </Stack.Toolbar.Button>
      <Stack.Toolbar.Menu icon={STACK_MORE_ICON} accessibilityLabel={t('result.more')}>
        <Stack.Toolbar.MenuAction
          icon={VOICE_NOTE_TOOLBAR_ICON.delete}
          destructive
          onPress={handleDelete}
        >
          {t('result.delete')}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}

interface UseVoiceNoteSaveMemoOptions {
  onMemoChanged: () => void;
}

function useSuspenseVoiceNoteSaveMemo({ onMemoChanged }: UseVoiceNoteSaveMemoOptions) {
  const accountId = useSuspenseMyAccountId();
  const [draftId] = useVoiceNoteDraftId();
  const note = useCurrentVoiceNote(accountId);
  const drafts = useVoiceNoteDraftRepository();
  const idGenerator = useIdGenerator();
  const mutation = useMutation(
    useApplyActionPlanMutationOptions({
      onMemoChanged,
      onSaved: () => {
        const latest = drafts.find(accountId, draftId);
        if (latest != null) {
          drafts.save(accountId, VoiceNotePolicy.withMemoSavedAt(latest, getNowInstant()));
        }
      },
    }),
  );
  const memo = VoiceNotePolicy.findDigestMemo(note);
  // isPending은 다음 렌더에야 켜진다. 응답을 기다리는 동안에는 렌더와 상관없이 다시 보내지 않는다
  const isSendingRef = useRef(false);

  const saveMemoRequest = (idempotencyKey: string | null) => {
    const latest = drafts.find(accountId, draftId);
    if (latest != null) {
      drafts.save(
        accountId,
        VoiceNotePolicy.withMemoSaveRequest(
          latest,
          idempotencyKey == null ? null : { idempotencyKey },
        ),
      );
    }
  };

  const saveMemo = () => {
    // 누른 순간의 초안을 읽는다. 렌더 때의 초안은 같은 프레임의 두 번째 탭에서 앞의 탭이 남긴 키와 저장한 사실을 아직 모른다
    const latest = drafts.find(accountId, draftId);
    if (memo == null || isSendingRef.current || latest?.memoSavedAt != null) {
      return;
    }
    isSendingRef.current = true;
    // 응답을 놓친 뒤 다시 눌러도 같은 키라 메모가 두 장이 되지 않는다
    const idempotencyKey = latest?.memoSaveRequest?.idempotencyKey ?? idGenerator.create();
    saveMemoRequest(idempotencyKey);
    mutation.mutate(
      {
        source: 'voice-note',
        sourceMemoId: null,
        actions: [memo],
        fallbackCategoryId: UNUSED_CATEGORY_ID,
        skippedCount: 0,
        idempotencyKey,
      },
      {
        onError: (error) => {
          if (isPlanKeyConflictError(error)) {
            saveMemoRequest(null);
          }
        },
        onSettled: () => {
          isSendingRef.current = false;
        },
      },
    );
  };

  return {
    saveMemo,
    canSaveMemo: memo != null,
    isMemoSaved: note.memoSavedAt != null,
    isSavingMemo: mutation.isPending,
  };
}
