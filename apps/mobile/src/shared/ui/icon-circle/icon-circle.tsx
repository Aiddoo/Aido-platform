import { cn } from '@src/shared/utils/cn';
import type { ComponentProps, ReactNode } from 'react';

import { Box } from '../box/box';

interface IconCircleProps extends Omit<ComponentProps<typeof Box>, 'children'> {
  icon: ReactNode;
}

/** 아이콘을 담는 원. 바탕색은 쓰는 쪽이 className으로 준다. 장식이라 accessibilityLabel을 받을 때만 그림으로 읽힌다 */
export function IconCircle({ icon, accessibilityLabel, className, ...props }: IconCircleProps) {
  const isLabelled = accessibilityLabel != null;

  return (
    <Box
      accessible={isLabelled}
      accessibilityRole={isLabelled ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!isLabelled}
      importantForAccessibility={isLabelled ? 'yes' : 'no-hide-descendants'}
      {...props}
      className={cn('size-11 items-center justify-center rounded-full', className)}
    >
      {icon}
    </Box>
  );
}
