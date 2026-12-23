import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useWatch } from 'react-hook-form';
import { match } from 'ts-pattern';

import type { TodoCommentComposer } from '../domains/todo-comment-composer.model';
import { EMPTY_TODO_COMMENT_FORM_VALUES } from '../schemas/todo-comment-form.schema';
import { useIsTodoCommentSubmitting } from './use-is-todo-comment-submitting';
import { useTodoCommentForm } from './use-todo-comment-form';

type TodoCommentBackAction = 'blocked' | 'closeComposer' | 'native';

interface TodoCommentBackActions {
  backAction: TodoCommentBackAction;
  interceptBack: () => boolean;
}

/** Header back과 Android back이 같은 순서로 동작한다. 작성기를 닫았으면 true를 돌려준다 */
export function useTodoCommentBack(): TodoCommentBackActions {
  const dismissKeyboard = useDismissKeyboard();
  const { control, reset } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const isSubmitting = useIsTodoCommentSubmitting();
  const backAction = getBackAction(mode, { isSubmitting });

  const interceptBack = () =>
    match(backAction)
      .with('blocked', () => true)
      .with('native', () => false)
      .with('closeComposer', () => {
        dismissKeyboard({ animated: false });
        reset(EMPTY_TODO_COMMENT_FORM_VALUES);
        return true;
      })
      .exhaustive();

  return { backAction, interceptBack };
}

/** 작성기가 열려 있으면 먼저 닫고, 아니면 화면을 닫는다. 보내는 중에는 초안을 지키려고 막는다 */
function getBackAction(
  composer: TodoCommentComposer,
  { isSubmitting }: { isSubmitting: boolean },
): TodoCommentBackAction {
  return match({ type: composer.type, isSubmitting })
    .returnType<TodoCommentBackAction>()
    .with({ isSubmitting: true }, () => 'blocked')
    .with({ type: 'new' }, () => 'native')
    .otherwise(() => 'closeComposer');
}
