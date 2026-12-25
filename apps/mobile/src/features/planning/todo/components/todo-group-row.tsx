import type { NamedAccessibilityAction } from '@src/shared/utils/accessibility-actions';
import type { ReactNode } from 'react';

import type { Todo } from '../domains/todo.model';

/** 묶음이 줄마다 알려 주는 것 */
export interface TodoGroupRowProps {
  isExpanded: boolean;
  onExpandedChange: (todoId: number, isExpanded: boolean) => void;
  /** "더 보기"로 새로 보인 첫 줄이라 스크린리더 초점을 받는다 */
  shouldTakeFocus?: boolean;
  /** 아래 셋은 끌 수 있는 목록 안의 줄에만 온다. 끝낸 할 일 묶음의 줄에는 없다 */
  onLongPress?: () => void;
  isHeld?: boolean;
  moveActions?: NamedAccessibilityAction[];
}

export type RenderTodoRow = (todo: Todo, rowProps: TodoGroupRowProps) => ReactNode;

interface TodoGroupRowComponentProps extends TodoGroupRowProps {
  todo: Todo;
  children: RenderTodoRow;
}

/** 줄 하나를 그리는 자리. 줄마다 나눠 두어 묶음이 다시 그려져도 받은 값이 같은 줄은 그대로다 */
export function TodoGroupRow({
  todo,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus,
  onLongPress,
  isHeld,
  moveActions,
  children,
}: TodoGroupRowComponentProps) {
  return children(todo, {
    isExpanded,
    onExpandedChange,
    shouldTakeFocus,
    onLongPress,
    isHeld,
    moveActions,
  });
}
