import { useUserApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { PERSISTED_QUERY_OPTIONS } from '@src/shared/constants/query-persistence';
import { useTranslation } from '@src/shared/i18n';
import { queryOptions } from '@tanstack/react-query';

import { type User, UserPolicy } from '../domains/user.model';
import { USER_QUERY_KEYS } from './user-query-keys';

function selectMe(user: User, { defaultName }: { defaultName: string }) {
  return {
    ...user,
    name: user.name ?? defaultName,
  };
}

export function selectUserProfile({ name, userTag, profileImage }: User) {
  return { name, userTag, profileImage };
}

export function selectProfileImage(user: User) {
  return user.profileImage;
}

export function selectAccountId(user: User) {
  return user.id;
}

export function selectPremiumAccess(user: User) {
  return user.premiumAccess;
}

export function selectIsNeverSubscribed(user: User) {
  return UserPolicy.isNeverSubscribed(user);
}

export function useGetMeQueryOptions() {
  const userApi = useUserApi();
  const { t } = useTranslation('user');
  const defaultName = t('profile.defaultName');
  const select = (user: User) => selectMe(user, { defaultName });

  return queryOptions({
    queryKey: USER_QUERY_KEYS.me(),
    queryFn: async ({ signal }) => unwrap(await userApi.getCurrentUser(signal)),
    select,
    // 오프라인으로 다시 열어도 프로필·프리미엄 판정이 마지막 서버 값을 유지한다
    ...PERSISTED_QUERY_OPTIONS,
  });
}
