import { defineStoredValue, storedJsonSchema } from '@src/shared/storage/define-stored-value';

import { todoSearchHistorySchema } from '../domains/todo-search-history.model';

/** 검색어는 할 일 내용이라 암호화하는 계정 저장소에 두고 로그아웃 때 지운다 */
export const todoSearchHistoryStoredValue = defineStoredValue({
  key: (accountId: string) => `aido_todo_recent_searches_v1:${encodeURIComponent(accountId)}`,
  area: 'account',
  schema: storedJsonSchema(todoSearchHistorySchema),
  fallback: { terms: [] },
});
