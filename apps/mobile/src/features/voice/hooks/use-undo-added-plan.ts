import {
  useTodoDeletionSession,
  useVoiceNoteDraftRepository,
} from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { createUndoTarget } from '@src/features/planning/todo/domains/todo-deletion.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { useState } from 'react';

import type { PlanReviewDraft } from '../domains/plan-review-draft.model';
import { VoiceNotePolicy } from '../domains/voice-note.model';
import { useVoiceNoteDraftId } from './use-voice-note-params';

/** 방금 추가한 할 일과 추가하기 전에 고르던 카드 */
export interface AddedPlan {
  todos: readonly Todo[];
  planDraft: PlanReviewDraft;
}

/** 방금 추가한 할 일을 지우고 고르던 자리로 돌아간다. 지우지 못하면 추가한 채로 남긴다 */
export function useUndoAddedPlan() {
  const { t } = useTranslation('voice');
  const accountId = useSuspenseMyAccountId();
  const [draftId] = useVoiceNoteDraftId();
  const drafts = useVoiceNoteDraftRepository();
  const todoDeletionSession = useTodoDeletionSession();
  const toast = useAppToast();
  const [isUndoing, setIsUndoing] = useState(false);

  const undo = useSingleTap(async ({ todos, planDraft }: AddedPlan) => {
    setIsUndoing(true);
    const isDeleted = await todoDeletionSession.deleteNow(todos.map(createUndoTarget));
    setIsUndoing(false);
    if (!isDeleted) {
      toast.error(t('added.undoFailed'));
      return;
    }
    const note = drafts.find(accountId, draftId);
    if (note != null) {
      drafts.save(accountId, VoiceNotePolicy.withApplyUndone(note, planDraft));
    }
  });

  return { undo, isUndoing };
}
