import type { LinkButton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

export interface TextButtonProps extends Omit<
  ComponentProps<typeof LinkButton>,
  'children' | 'size' | 'variant'
> {
  children: ReactNode;
  size?: 'sm' | 'md';
  /** `arrow`는 다른 화면으로 갈 때, `underline`은 글 옆이나 약관처럼 링크로 보여야 할 때 */
  variant?: 'arrow' | 'underline';
  /** 하늘처럼 늘 어두운 배경 위에서는 `onSky` */
  tone?: 'neutral' | 'onSky';
}
