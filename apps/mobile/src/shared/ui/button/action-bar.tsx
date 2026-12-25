import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Box } from '../box/box';
import { ReadableContent } from '../readable-content/readable-content';
import { getActionBarPadding } from './action-bar-padding';

/** 읽고 누르기만 하는 화면의 아래 버튼 자리. 입력 칸이 있는 화면은 `KeyboardAdaptiveButton`을 쓴다 */
export function ActionBar({
  gap = 8,
  className,
  style,
  children,
  ...props
}: ComponentProps<typeof Box>) {
  const insets = useSafeAreaInsets();

  return (
    <Box {...props} className={cn('pt-2', className)} style={[getActionBarPadding(insets), style]}>
      <ReadableContent gap={gap}>{children}</ReadableContent>
    </Box>
  );
}
