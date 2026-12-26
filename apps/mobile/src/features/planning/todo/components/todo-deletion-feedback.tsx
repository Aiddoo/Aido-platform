import { useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import { useMutationErrorFeedback } from '@src/shared/query/use-mutation-error-feedback';
import { useAppToast } from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { useEffect, useEffectEvent, useRef } from 'react';
import { match } from 'ts-pattern';

import { useTodoSeriesFailureFeedback } from '../queries/todo-series.mutations';
import type { TodoDeletionEvent } from '../services/todo-deletion.session';
import { formatTodoDeletionMessage } from '../utils/todo-deletion.view-model';

const DELETE_FAILED_KEYS = {
  todo: 'todo:toast.todoDeleteFailed',
  'sub-todo': 'todo:toast.subTodoDeleteFailed',
} as const;

/** 지운 시트와 화면이 닫힌 뒤에도 되돌리기와 실패를 알리도록 Provider 트리에 한 번 둔다 */
export function TodoDeletionFeedback() {
  const { t } = useTranslation('common');
  const todoDeletionSession = useTodoDeletionSession();
  const toast = useAppToast();
  const { trackEvent } = useTrack();
  const showMutationError = useMutationErrorFeedback();
  const showTodoSeriesFailure = useTodoSeriesFailureFeedback();
  const hideUndoToastRef = useRef(noop);

  const handleDeletionEvent = useEffectEvent((event: TodoDeletionEvent) =>
    match(event)
      .with({ type: 'held' }, ({ deletions, undo }) => {
        // 앞 토스트가 남으면 새 토스트가 닫힌 뒤 옛 개수로 다시 보인다
        hideUndoToastRef.current();
        hideUndoToastRef.current = toast.success(formatTodoDeletionMessage(deletions), {
          action: { label: t('actions.undo'), onPress: undo },
        });
      })
      .with({ type: 'released' }, () => hideUndoToastRef.current())
      .with({ type: 'undone' }, ({ deletions }) => {
        const todoCount = deletions.filter(({ kind }) => kind === 'todo').length;
        if (todoCount > 0) {
          trackEvent('todo_undo_completed', { kind: 'delete', todo_count: todoCount });
        }
      })
      .with({ type: 'deleted', deletion: { kind: 'todo' } }, ({ deletion: { todo, scope } }) => {
        trackEvent('todo_deleted', { todo_id: todo.id });
        if (scope != null) {
          trackEvent('todo_series_deleted', { scope });
        }
      })
      .with(
        { type: 'deleted', deletion: { kind: 'sub-todo' } },
        ({ deletion: { todo, subTodo } }) =>
          trackEvent('todo_item_deleted', { todo_id: todo.id, item_id: subTodo.id }),
      )
      .with({ type: 'failed' }, ({ deletion, error }) => {
        if (!showTodoSeriesFailure(error)) {
          showMutationError(error, {
            feature: 'todo',
            fallbackKey: DELETE_FAILED_KEYS[deletion.kind],
          });
        }
      })
      .exhaustive(),
  );

  useEffect(
    () => todoDeletionSession.subscribe((event) => handleDeletionEvent(event)),
    [todoDeletionSession],
  );

  return null;
}
