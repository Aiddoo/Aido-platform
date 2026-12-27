import type { FriendTodo } from '@src/features/planning/todo/domains/friend-todo.model';
import type { NudgeAvailabilityState } from '@src/shared/domains/nudge-availability.model';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';

import { useExplainSentNudge } from '../hooks/use-explain-sent-nudge';
import { NudgePawButton } from './nudge-paw-button';

interface FriendTodoNudgeActionProps {
  todo: Pick<FriendTodo, 'title' | 'nudgeAvailability'>;
  /** 화면이 한 번 읽은 지금으로 정한 상태. 줄마다 시각을 구독하지 않는다 */
  state: NudgeAvailabilityState;
  onPress: () => void;
}

/** 친구 할 일 줄과 상세의 콕. 찌를 수 없는 할 일에는 없고, 이미 보냈으면 언제 다시 보낼 수 있는지 알린다 */
export function FriendTodoNudgeAction({ todo, state, onPress }: FriendTodoNudgeActionProps) {
  const { t } = useTranslation('todo');
  const explainSentNudge = useSingleTap(useExplainSentNudge());

  if (state === 'UNAVAILABLE') {
    return null;
  }

  const isSent = state === 'SENT';

  return (
    <NudgePawButton
      isSent={isSent}
      accessibilityLabel={t(`friendTodo.nudgeLabel.${state}`, { title: todo.title })}
      onPress={isSent ? () => explainSentNudge(todo.nudgeAvailability) : onPress}
    />
  );
}
