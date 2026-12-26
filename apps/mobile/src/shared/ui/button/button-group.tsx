import { useFontScale } from '@src/shared/providers/font-scale-provider';
import type { ComponentProps, ReactNode } from 'react';

import { Box } from '../box/box';
import { HStack } from '../h-stack/h-stack';
import { VStack } from '../v-stack/v-stack';

interface ButtonGroupProps extends Omit<ComponentProps<typeof Box>, 'children'> {
  /** 권하는 버튼. 나란히 두면 오른쪽, 쌓으면 위에 온다 */
  primary: ReactNode;
  secondary: ReactNode;
}

/** 버튼 두 개를 같은 폭으로 둔다. 가장 큰 글자에서는 말이 잘리지 않게 위아래로 쌓는다 */
export function ButtonGroup({ primary, secondary, ...props }: ButtonGroupProps) {
  const { fontScale } = useFontScale();

  if (fontScale === 'xlarge') {
    return (
      <VStack gap={8} {...props}>
        {primary}
        {secondary}
      </VStack>
    );
  }

  return (
    <HStack gap={8} align="center" {...props}>
      <Box className="flex-1">{secondary}</Box>
      <Box className="flex-1">{primary}</Box>
    </HStack>
  );
}
