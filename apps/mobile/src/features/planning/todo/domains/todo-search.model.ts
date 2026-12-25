import { TODO_SEARCH_LIMITS, TODO_SEARCH_SORTS } from '@aido/api/vocabulary';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { last } from 'es-toolkit';
import { z } from 'zod';

import { type TodoDeletionTarget, TodoDeletionPolicy } from './todo-deletion.model';
import { todoSchema } from './todo.model';

/** 무엇을 어떤 순서로 찾는지. 쪽을 나눠 받으므로 순서는 서버가 정렬한다 */
const todoSearchSchema = z.object({ term: z.string(), sort: z.enum(TODO_SEARCH_SORTS) });
export type TodoSearch = z.infer<typeof todoSearchSchema>;

const todoSearchPageSchema = cursorPageSchema(todoSchema, z.int());
export type TodoSearchPage = z.infer<typeof todoSearchPageSchema>;

// 입력칸에 담을 수 있는 글. 서버가 받는 길이를 넘는 글자는 버린다
export function limitTodoSearchText(text: string): string {
  return truncateGraphemes(text, TODO_SEARCH_LIMITS.TERM_MAX_LENGTH);
}

// 더 적을 자리가 없는가
export function isTodoSearchTextFull(text: string): boolean {
  return TODO_SEARCH_LIMITS.TERM_MAX_LENGTH <= text.length;
}

// 입력한 글에서 서버가 받는 검색어를 만든다. 앞뒤 공백만 있으면 검색어가 아니고(null) 긴 글은 한도까지만 찾는다
export function findTodoSearchTerm(text: string): string | null {
  const term = limitTodoSearchText(text.trim()).trim();
  return term === '' ? null : term;
}

export const TodoSearchPagePolicy = {
  // 서버는 커서로 준 할 일의 자리부터 잇는다. 그사이 지운 할 일을 커서로 보내면 빈 쪽이 와서 남은 마지막 할 일로 잇는다
  findNextCursor(pages: readonly TodoSearchPage[]): number | null {
    const nextCursor = last(pages)?.nextCursor ?? null;
    if (nextCursor == null) {
      return null;
    }
    return last(pages.flatMap((page) => page.items))?.id ?? nextCursor;
  },

  withoutDeletedTodos(
    page: TodoSearchPage,
    deletions: readonly TodoDeletionTarget[],
  ): TodoSearchPage {
    return { ...page, items: TodoDeletionPolicy.withoutDeleted(deletions, page.items) };
  },
};
