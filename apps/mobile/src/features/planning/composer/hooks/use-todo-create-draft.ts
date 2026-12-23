import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useDraftStorage } from '@src/shared/draft/use-draft-storage';
import { noop } from 'es-toolkit';
import { useState } from 'react';

import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';
import { createTodoCreateDraftKey, hasTodoCreateDraftText } from '../utils/todo-create-draft';

interface TodoCreateDraftActions {
  /** 이어 쓸 초안. 없거나 초안을 쓰지 않는 창이면 undefined다 */
  restoredDraft: TodoCreateFormValues | undefined;
  saveDraft: (values: TodoCreateFormValues) => void;
  clearDraft: () => void;
  /** 닫은 뒤 다시 열면 쓰던 값이 돌아온다 */
  isResumable: boolean;
}

/**
 * 쓰다 닫은 새 할 일을 계정마다 하나 기억한다.
 * 링크·"하나 더 만들기"로 값을 채워 연 창은 초안을 읽지도 쓰지도 않아 채운 값과 쓰던 초안이 서로 덮지 않는다
 */
export function useTodoCreateDraft({
  isPrefilled,
}: {
  isPrefilled: boolean;
}): TodoCreateDraftActions {
  // 내 정보를 기다리거나 실패로 막지 않는다. 열 때 계정을 모르면 그 창은 초안 없이 쓴다
  const [accountId] = useState(useMyAccountId());
  const { restoredDraft, saveDraft, clearDraft } = useDraftStorage(
    createTodoCreateDraftKey({ userId: accountId ?? '' }),
  );

  if (isPrefilled || accountId == null) {
    return { restoredDraft: undefined, saveDraft: noop, clearDraft: noop, isResumable: false };
  }

  return {
    restoredDraft,
    saveDraft: (values) => {
      if (hasTodoCreateDraftText(values)) {
        saveDraft(values);

        return;
      }
      clearDraft();
    },
    clearDraft,
    isResumable: true,
  };
}
