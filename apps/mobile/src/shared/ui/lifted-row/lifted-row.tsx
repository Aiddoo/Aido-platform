import { cn } from '@src/shared/utils/cn';
import type { PropsWithChildren } from 'react';
import { useIsActive } from 'react-native-reorderable-list';

import { Box } from '../box/box';

interface LiftedRowProps extends PropsWithChildren {
  /** 떠오른 면의 자리. 글이 줄 끝에 붙은 목록은 `-inset-x-2`로 면을 글보다 넓힌다 */
  className?: string;
}

/** 끌어서 순서를 바꾸는 줄. 집으면 종이처럼 떠올라 지나가는 줄을 덮는다. `useReorderableList`를 쓰는 목록의 줄마다 가장 바깥에 둔다 */
export function LiftedRow({ className, children }: LiftedRowProps) {
  const isHeld = useIsActive();

  return (
    <Box>
      {isHeld && (
        <Box
          className={cn(
            'absolute inset-0 rounded-field border border-separator bg-overlay shadow-floating',
            className,
          )}
        />
      )}
      {children}
    </Box>
  );
}
