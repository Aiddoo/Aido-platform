import { createDraftKey } from '@src/shared/draft/draft.model';

import { todoCreateDraftSchema } from '../schemas/todo-create-draft.schema';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';

/** 쓰다 닫은 새 할 일. 계정마다 하나이고 만들면 지운다 */
export function createTodoCreateDraftKey({ userId }: { userId: string }) {
  return createDraftKey({
    ownerId: userId,
    scope: 'todo-create',
    target: ['create'],
    schema: todoCreateDraftSchema,
  });
}

/** 글을 쓴 폼만 초안으로 남긴다. 칩만 바꾸고 닫은 것은 다음에 빈 창으로 연다 */
export function hasTodoCreateDraftText({
  title,
  subTodoTitles,
}: Pick<TodoCreateFormValues, 'title' | 'subTodoTitles'>): boolean {
  return [title, ...subTodoTitles].some((text) => text.trim() !== '');
}
