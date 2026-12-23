import { TODO_SEARCH_LIMITS } from '@aido/api/vocabulary';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { z } from 'zod';

import { type TodoDeletionTarget, TodoDeletionPolicy } from './todo-deletion.model';
import { todoSchema } from './todo.model';

const todoSearchPageSchema = cursorPageSchema(todoSchema, z.int());
export type TodoSearchPage = z.infer<typeof todoSearchPageSchema>;

// 입력한 글에서 서버가 받는 검색어를 만든다. 앞뒤 공백만 있으면 검색어가 아니고(null) 긴 글은 한도까지만 찾는다
export function findTodoSearchTerm(text: string): string | null {
  const term = truncateGraphemes(text.trim(), TODO_SEARCH_LIMITS.TERM_MAX_LENGTH).trim();
  return term === '' ? null : term;
}

export const TodoSearchPagePolicy = {
  withoutDeletedTodos(
    page: TodoSearchPage,
    deletions: readonly TodoDeletionTarget[],
  ): TodoSearchPage {
    return { ...page, items: TodoDeletionPolicy.withoutDeleted(deletions, page.items) };
  },
};
