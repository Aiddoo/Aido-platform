import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useStoredValue } from '@src/shared/storage/use-stored-value';

import { TodoSearchHistoryPolicy } from '../domains/todo-search-history.model';
import { todoSearchHistoryStoredValue } from '../schemas/todo-search-history-storage.schema';

interface TodoSearchHistoryActions {
  addTerm: (term: string) => void;
  removeTerm: (term: string) => void;
  clearTerms: () => void;
}

/** 이 계정의 최근 검색어. 계정을 읽기 전에는 비어 있고 저장하지 않는다 */
export function useTodoSearchHistory(): [terms: string[], actions: TodoSearchHistoryActions] {
  const accountId = useMyAccountId();
  const [history, setHistory] = useStoredValue(todoSearchHistoryStoredValue, accountId);

  return [
    history.terms,
    {
      addTerm: (term) => setHistory(TodoSearchHistoryPolicy.withTermAdded(history, term)),
      removeTerm: (term) => setHistory(TodoSearchHistoryPolicy.withTermRemoved(history, term)),
      clearTerms: () => setHistory(todoSearchHistoryStoredValue.fallback),
    },
  ];
}
