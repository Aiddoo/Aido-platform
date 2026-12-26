import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { t } from '@src/shared/i18n';

import type { AddingOrigin } from '../domains/quick-voice.model';

/** 말로 적은 할 일을 알리는 한 줄. 하나면 언제 무엇인지, 여럿이면 몇 개인지 말한다 */
export function formatAddedTodos(
  { origin, todos }: { origin: AddingOrigin; todos: readonly Todo[] },
  { formatSchedule }: { formatSchedule: (todo: Todo) => string },
): string {
  const [todo, ...others] = todos;
  if (todo == null || 0 < others.length) {
    return t('voice:added.several', { count: todos.length });
  }
  const schedule = formatSchedule(todo);
  return origin === 'whole'
    ? t('voice:added.whole', { schedule })
    : t('voice:added.one', { schedule, title: todo.title });
}
