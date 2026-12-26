import { cn } from '@src/shared/utils/cn';
import type { PropsWithChildren } from 'react';
import { useIsActive } from 'react-native-reorderable-list';

import { Box } from '../box/box';

/** 끌어서 순서를 바꾸는 줄. 집으면 종이처럼 떠올라 지나가는 줄을 덮는다. `useReorderableList`를 쓰는 목록의 줄마다 가장 바깥에 둔다 */
export function LiftedRow({ children }: PropsWithChildren) {
  const isHeld = useIsActive();

  return (
    <Box className={cn(isHeld && 'rounded-field bg-overlay shadow-md shadow-black/10')}>
      {children}
    </Box>
  );
}
