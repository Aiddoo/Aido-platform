import type { Button } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import type { PressableProps } from 'react-native';
import type { VariantProps } from 'tailwind-variants';

import type { buttonVariants } from './button.variants';

// heroui는 Reanimated `AnimatedProps`라 onPress에 SharedValue까지 받는다. 누름 처리는 RN Pressable 원본 모양으로 받는다
export interface ButtonProps
  extends
    Omit<
      ComponentProps<typeof Button>,
      | 'animation'
      | 'background'
      | 'children'
      | 'feedbackVariant'
      | 'isIconOnly'
      | 'onPress'
      | 'size'
      | 'variant'
    >,
    Pick<PressableProps, 'onPress'>,
    Pick<VariantProps<typeof buttonVariants>, 'size' | 'variant'> {
  children: ReactNode;
  /** 색과 폭을 그대로 두고 글자 자리에 돌아가는 표시를 보인다 */
  isLoading?: boolean;
}

export type ButtonLabelProps = ComponentProps<typeof Button.Label>;
