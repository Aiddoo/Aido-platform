import { HStack } from '@src/shared/ui';
import type { ReactNode } from 'react';

/** 버튼 아래에 나란히 두는 글자 버튼들. 좁거나 글자가 크면 줄을 바꾼다 */
export function AuthLinkRow({ children }: { children: ReactNode }) {
  return (
    <HStack justify="center" align="center" className="flex-wrap gap-x-6 gap-y-4">
      {children}
    </HStack>
  );
}
