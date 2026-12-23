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

/** 지운 시트와 화면이 닫힌 뒤에도 되돌리기와 실패를 알리도록 Provider 트리에 한 번 둔다 */
export function TodoDeletionFeedback() {
  const { t } = useTranslation(['todo', 'common']);
  const todoDeletionSession = useTodoDeletionSession();
  const toast = useAppToast();
  const { trackEvent } = useTrack();
  const showMutationError = useMutationErrorFeedback();
  const showTodoSeriesFailure = useTodoSeriesFailureFeedback();
  const hideUndoToastRef = useRef(noop);

  const handleDeletionEvent = useEffectEvent((event: TodoDeletionEvent) =>
    match(event)
      .with({ type: 'held' }, ({ count, undo }) => {
        // 앞 토스트가 남으면 새 토스트가 닫힌 뒤 옛 개수로 다시 보인다
        hideUndoToastRef.current();
        hideUndoToastRef.current = toast.success(
          count === 1 ? t('toast.todoDeleted') : t('toast.todosDeleted', { count }),
          { action: { label: t('common:actions.undo'), onPress: undo } },
        );
      })
      .with({ type: 'released' }, () => hideUndoToastRef.current())
      .with({ type: 'undone' }, ({ count }) =>
        trackEvent('todo_undo_completed', { kind: 'delete', todo_count: count }),
      )
      .with({ type: 'deleted' }, ({ deletion: { todo, scope } }) => {
        trackEvent('todo_deleted', { todo_id: todo.id });
        if (scope != null) {
          trackEvent('todo_series_deleted', { scope });
        }
      })
      .with({ type: 'failed' }, ({ error }) => {
        if (!showTodoSeriesFailure(error)) {
          showMutationError(error, {
            feature: 'todo',
            fallbackKey: 'todo:toast.deleteFailedRetry',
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
