import type { FriendTodo } from '@src/features/planning/todo/domains/friend-todo.model';
import type { NudgeAvailabilityState } from '@src/shared/domains/nudge-availability.model';
import { useTranslation } from '@src/shared/i18n';

import { NudgePawButton } from './nudge-paw-button';

interface FriendTodoNudgeActionProps {
  todo: FriendTodo;
  /** 목록이 한 번 읽은 지금으로 정한 상태. 줄마다 시각을 구독하지 않는다 */
  state: NudgeAvailabilityState;
  onPress: () => void;
}

/** 친구 할 일 줄의 콕. 찌를 수 없는 줄에는 없다 */
export function FriendTodoNudgeAction({ todo, state, onPress }: FriendTodoNudgeActionProps) {
  const { t } = useTranslation('todo');

  if (state === 'UNAVAILABLE') {
    return null;
  }

  const isSent = state === 'SENT';

  return (
    <NudgePawButton
      isSent={isSent}
      isDisabled={isSent}
      accessibilityLabel={t(`friendTodo.nudgeLabel.${state}`, { title: todo.title })}
      onPress={onPress}
    />
  );
}
