import type { FriendTodo } from '@src/features/planning/todo/domains/friend-todo.model';
import type { NudgeAvailabilityState } from '@src/shared/domains/nudge-availability.model';
import { useTranslation } from '@src/shared/i18n';
import { Box } from '@src/shared/ui';

import { NudgePawButton } from './nudge-paw-button';

interface FriendTodoNudgeActionProps {
  todo: FriendTodo;
  /** 목록이 한 번 읽은 지금으로 정한 상태. 줄마다 시각을 구독하지 않는다 */
  state: NudgeAvailabilityState;
  onPress: () => void;
}

/** 친구 할 일 줄 끝의 콕 자리. 찌를 수 없는 줄도 자리를 비워 두어 댓글 버튼이 세로로 맞는다 */
export function FriendTodoNudgeAction({ todo, state, onPress }: FriendTodoNudgeActionProps) {
  const { t } = useTranslation('todo');

  if (state === 'UNAVAILABLE') {
    return <Box className="size-11" />;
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
