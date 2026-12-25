import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

import { Box } from '../box/box';

type DashedDividerProps = Omit<ComponentProps<typeof Box>, 'children'>;

export function DashedDivider({ className, ...props }: DashedDividerProps) {
  return (
    <Box
      accessibilityElementsHidden
      importantForAccessibility="no"
      {...props}
      className={cn('border-b border-dashed border-gray-3', className)}
    />
  );
}
