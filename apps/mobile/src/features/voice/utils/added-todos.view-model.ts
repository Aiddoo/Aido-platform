import { hasTodoPriority, type Todo } from '@src/features/planning/todo/domains/todo.model';
import { t } from '@src/shared/i18n';
import { compact } from 'es-toolkit';

import type { AddingOrigin } from '../domains/quick-voice.model';

const PART_SEPARATOR = ' · ';

interface AddedTodoFormats {
  formatSchedule: (todo: Todo) => string;
  /** 따로 정한 알림이 없으면 null이다 */
  formatReminder: (todo: Todo) => string | null;
}

/** 말로 적은 할 일을 알리는 한 줄. 하나면 무엇을 어디에 적었는지, 여럿이면 몇 개인지 말한다 */
export function formatAddedTodos(
  { origin, todos }: { origin: AddingOrigin; todos: readonly Todo[] },
  { formatSchedule, formatReminder }: AddedTodoFormats,
): string {
  const [todo, ...others] = todos;
  if (todo == null || 0 < others.length) {
    return t('voice:added.several', { count: todos.length });
  }
  const schedule = formatSchedule(todo);
  if (origin === 'whole') {
    return t('voice:added.whole', { schedule });
  }
  return compact([
    schedule,
    todo.title,
    todo.category.name,
    hasTodoPriority(todo.priority) && t(`todo:priority.${todo.priority}`),
    formatReminder(todo),
    0 < todo.subTodos.length && t('voice:added.subTodos', { count: todo.subTodos.length }),
  ]).join(PART_SEPARATOR);
}
