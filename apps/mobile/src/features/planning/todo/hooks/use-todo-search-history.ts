import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { readStoredValue } from '@src/shared/storage/define-stored-value';
import { useStoredValue, useStoredValueStorage } from '@src/shared/storage/use-stored-value';

import {
  type TodoSearchHistory,
  TodoSearchHistoryPolicy,
} from '../domains/todo-search-history.model';
import { todoSearchHistoryStoredValue } from '../schemas/todo-search-history-storage.schema';

interface TodoSearchHistoryActions {
  addTerm: (term: string) => void;
  removeTerm: (term: string) => void;
  restoreTerm: (removed: { term: string; index: number }) => void;
  clearTerms: () => void;
}

/** 이 계정의 최근 검색어. 계정을 읽기 전에는 비어 있고 저장하지 않는다 */
export function useTodoSearchHistory(): [terms: string[], actions: TodoSearchHistoryActions] {
  const accountId = useMyAccountId();
  const [{ terms }, setHistory] = useStoredValue(todoSearchHistoryStoredValue, accountId);
  const storage = useStoredValueStorage(todoSearchHistoryStoredValue);

  // 되돌리기는 지운 뒤 한참 지나 눌릴 수 있어 그때 저장된 값에서 고친다
  const update = (change: (history: TodoSearchHistory) => TodoSearchHistory) =>
    setHistory(change(readStoredValue(storage, todoSearchHistoryStoredValue, accountId)));

  return [
    terms,
    {
      addTerm: (term) => update((history) => TodoSearchHistoryPolicy.withTermAdded(history, term)),
      removeTerm: (term) =>
        update((history) => TodoSearchHistoryPolicy.withTermRemoved(history, term)),
      restoreTerm: (removed) =>
        update((history) => TodoSearchHistoryPolicy.withTermRestored(history, removed)),
      clearTerms: () => setHistory(todoSearchHistoryStoredValue.fallback),
    },
  ];
}
