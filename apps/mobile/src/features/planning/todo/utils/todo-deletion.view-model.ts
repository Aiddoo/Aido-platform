import { t } from '@src/shared/i18n';

import type { TodoDeletionTarget } from '../domains/todo-deletion.model';

/** 되돌리기 토스트의 말. 이어서 지우면 한 묶음이라 하위 할 일까지 함께 센다 */
export function formatTodoDeletionMessage(deletions: readonly TodoDeletionTarget[]): string {
  const [first, ...rest] = deletions;
  if (first == null || rest.length > 0) {
    return t('todo:toast.todosDeleted', { count: deletions.length });
  }
  return first.kind === 'todo' ? t('todo:toast.todoDeleted') : t('todo:toast.subTodoDeleted');
}
