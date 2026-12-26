import { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import type { MascotCoat } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';

import type { User } from '../domains/user.model';
import { useGetMeQueryOptions } from '../queries/user.queries';

const DEFAULT_COAT: MascotCoat = 'default';

/** 사진을 올렸거나 모르는 키면 기본 고양이다 */
function selectMascotCoat({ profileImage }: User): MascotCoat {
  return PROFILE_ICON_KEYS.find((key) => key === profileImage) ?? DEFAULT_COAT;
}

/** 회원이 프로필에서 고른 고양이. 로그인 전에도 쓰여 요청하지 않고 받아 둔 내 정보만 읽고, 없으면 기본 고양이다 */
export function useMyMascotCoat(): MascotCoat {
  const { data: coat = DEFAULT_COAT } = useQuery({
    ...useGetMeQueryOptions(),
    select: selectMascotCoat,
    enabled: false,
  });

  return coat;
}
