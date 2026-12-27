import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { Mascot, SheetDecorationProvider } from '@src/shared/ui';
import type { PropsWithChildren } from 'react';

/** 묻는 시트에 회원이 프로필에서 고른 고양이를 앉힌다 */
export function SheetMascotProvider({ children }: PropsWithChildren) {
  const coat = useMyMascotCoat();

  return (
    <SheetDecorationProvider decoration={<Mascot pose="holding" coat={coat} className="h-24" />}>
      {children}
    </SheetDecorationProvider>
  );
}
