import { patchQueryData } from '@src/shared/query/patch-queries-data';
import { invalidateAfterMutations } from '@src/shared/query/refetch-after-mutations';
import {
  beginOverlappingWrite,
  settleOverlappingWrite,
} from '@src/shared/query/settle-overlapping-write';
import {
  type DefaultError,
  hashKey,
  type Query,
  type QueryClient,
  type QueryExecuteOptions,
} from '@tanstack/react-query';

import { type User } from '../domains/user.model';
import { USER_MUTATION_KEYS } from './user-mutation-keys';
import { USER_QUERY_KEYS } from './user-query-keys';

/** 조회 함수가 DI Api를 써서 `useGetMeQueryOptions`가 만들고 고른 값(select)은 옵션이 정한다 */
type MeQueryOptions<TData> = QueryExecuteOptions<
  User,
  DefaultError,
  TData,
  User,
  ReturnType<typeof USER_QUERY_KEYS.me>
>;

/** 콜백·mutation 성공 처리처럼 훅 밖에서 현재 사용자가 필요할 때 쓴다 */
export function getCachedMe(queryClient: QueryClient): User | undefined {
  return queryClient.getQueryData(USER_QUERY_KEYS.me());
}

/** 받은 내 정보가 있으면 그대로, 없으면 받는다. 옵션의 select를 거친 값이다 */
export function ensureMe<TData>(queryClient: QueryClient, options: MeQueryOptions<TData>) {
  return queryClient.query({ ...options, staleTime: 'static' });
}

const PROFILE_WRITE = {
  mutationKey: USER_MUTATION_KEYS.updateProfile(),
  queryKey: USER_QUERY_KEYS.me(),
} as const;

/** 프로필을 낙관적으로 쓰기 전에 부른다. 돌려준 값을 `settleProfileWrite`에 넘긴다 */
export function beginProfileWrite(queryClient: QueryClient) {
  return beginOverlappingWrite(queryClient, PROFILE_WRITE);
}

/** 받은 내 정보가 있을 때만 바꾼다 */
export function updateMeInCache(queryClient: QueryClient, update: (me: User) => User) {
  patchQueryData<User>(queryClient, USER_QUERY_KEYS.me(), (me) => (me == null ? me : update(me)));
}

/** 프로필 저장 응답을 쓴다. 겹친 저장은 응답 대신 마지막에 서버 값을 다시 받는다 */
export function settleProfileWrite(
  queryClient: QueryClient,
  { needsRefetch, writeResponse }: { needsRefetch: boolean; writeResponse: () => void },
) {
  return settleOverlappingWrite(queryClient, { ...PROFILE_WRITE, needsRefetch, writeResponse });
}

export function invalidateMe(queryClient: QueryClient) {
  return invalidateAfterMutations(queryClient, {
    mutationKeys: [USER_MUTATION_KEYS.updateProfile()],
    queryKey: USER_QUERY_KEYS.me(),
  });
}

export function refetchMe(queryClient: QueryClient) {
  return queryClient.refetchQueries({ queryKey: USER_QUERY_KEYS.me(), exact: true });
}

export function isMeQuery(query: Pick<Query, 'queryHash'>): boolean {
  return query.queryHash === hashKey(USER_QUERY_KEYS.me());
}
