import { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import type { User } from '@src/features/identity/user/domains/user.model';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { Mascot, type MascotCoat, SheetDecorationProvider } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';

const DEFAULT_COAT: MascotCoat = 'default';

/** 사진을 올렸거나 모르는 키면 기본 고양이다 */
function selectMascotCoat({ profileImage }: User): MascotCoat {
  return PROFILE_ICON_KEYS.find((key) => key === profileImage) ?? DEFAULT_COAT;
}

/** 묻는 시트에 회원이 프로필에서 고른 고양이를 앉힌다 */
export function SheetMascotProvider({ children }: PropsWithChildren) {
  // 로그인 전에도 있는 Provider라 요청하지 않고 받아 둔 내 정보만 읽는다. 없으면 기본 고양이다
  const { data: coat = DEFAULT_COAT } = useQuery({
    ...useGetMeQueryOptions(),
    select: selectMascotCoat,
    enabled: false,
  });

  return (
    <SheetDecorationProvider decoration={<Mascot pose="holding" coat={coat} className="h-24" />}>
      {children}
    </SheetDecorationProvider>
  );
}
