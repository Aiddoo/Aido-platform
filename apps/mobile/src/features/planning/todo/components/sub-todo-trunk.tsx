import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { ThreadLineTrunk } from '@src/shared/ui';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from 'react-native-reanimated';

import { SUB_TODO_THREAD } from '../constants/todo-row.constants';
import type { Todo } from '../domains/todo.model';

/** 실이 하위 줄의 높이와 함께 옅어지고 짙어진다. 처음부터 펼친 줄은 움직임 없이 그린다 */
const TRUNK_FADE = {
  full: {
    entering: FadeIn.duration(ANIMATION.durationMs.normal),
    exiting: FadeOut.duration(ANIMATION.durationMs.normal),
  },
  light: {},
  still: {},
} as const satisfies Record<
  EffectLevel,
  Pick<ComponentProps<typeof Animated.View>, 'entering' | 'exiting'>
>;

interface SubTodoTrunkProps {
  todo: Todo;
  isVisible: boolean;
}

/** 부모 도장에서 하위 할 일로 내려가는 실. 하위 할 일을 하나라도 끝내면 카테고리 색으로 물든다 */
export function SubTodoTrunk({ todo, isVisible }: SubTodoTrunkProps) {
  const effectLevel = useEffectLevel();

  return (
    <LayoutAnimationConfig skipEntering>
      {isVisible && (
        <Animated.View
          {...TRUNK_FADE[effectLevel]}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <ThreadLineTrunk
            x={SUB_TODO_THREAD.x}
            top={SUB_TODO_THREAD.top}
            color={todo.category.color}
            isDone={todo.subTodos.some((subTodo) => subTodo.completed)}
          />
        </Animated.View>
      )}
    </LayoutAnimationConfig>
  );
}
