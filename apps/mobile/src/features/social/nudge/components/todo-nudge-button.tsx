import { useTranslation } from '@src/shared/i18n';
import type { ComponentProps } from 'react';

import { useOpenTodoNudge } from '../hooks/use-open-todo-nudge';
import type { NudgeReceiver, NudgeTargetTodo } from './nudge-bottom-sheet';
import { NudgePawButton } from './nudge-paw-button';

interface TodoNudgeButtonProps extends Omit<
  ComponentProps<typeof NudgePawButton>,
  'accessibilityLabel'
> {
  receiver: NudgeReceiver;
  todo: NudgeTargetTodo;
}

/** 할 일 하나를 보는 화면의 콕 버튼. 줄이 여럿인 목록은 한 번 연 `useOpenTodoNudge`를 줄에 넘긴다 */
export function TodoNudgeButton({ receiver, todo, onPress, ...props }: TodoNudgeButtonProps) {
  const { t } = useTranslation('todo');
  const openTodoNudge = useOpenTodoNudge();

  return (
    <NudgePawButton
      {...props}
      accessibilityLabel={t('friendTodo.nudge')}
      onPress={(event) => {
        openTodoNudge({ receiver, todo });
        // asChild 트리거·코치마크가 자식에 넣은 onPress를 이어 불러 그 누름이 사라지지 않게 한다
        if (typeof onPress === 'function') {
          onPress(event);
        }
      }}
    />
  );
}
