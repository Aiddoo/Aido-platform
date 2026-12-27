import { useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { useActionToastDurationMs } from '@src/shared/ui';

import type { TodoDeletionTarget } from '../domains/todo-deletion.model';

/** 화면에서 바로 빼고 되돌리기 토스트가 떠 있는 동안 기다렸다 보낸다. 결과 안내는 `TodoDeletionFeedback`이 한다 */
export function useDeleteTodo() {
  const todoDeletionSession = useTodoDeletionSession();
  const holdMs = useActionToastDurationMs();

  return (target: TodoDeletionTarget) => todoDeletionSession.hold(target, { holdMs });
}
