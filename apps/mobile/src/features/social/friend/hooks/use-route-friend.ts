import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useInfiniteQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { useEffect } from 'react';
import { match, P } from 'ts-pattern';

import type { FriendUser } from '../domains/friend.model';
import { useGetFriendInfiniteQueryOptions } from '../queries/friend.queries';
import { friendParamsSchema } from '../schemas/friend-params.schema';

/** route의 친구를 친구 목록에서 찾은 결과. 아직 읽는 중·읽지 못함·찾음·더는 친구가 아님이다 */
export type RouteFriend =
  | { status: 'loading' }
  | { status: 'error'; error: unknown; reset: () => void }
  | { status: 'ready'; friend: FriendUser }
  | { status: 'missing' };

/** route의 friendId를 친구 목록에서 확인한다. 아직 읽지 않은 쪽에 있으면 이어 읽고, 끝까지 없으면 더는 친구가 아니다 */
export function useRouteFriend(): RouteFriend {
  const [{ friendId }] = useRouteParams(friendParamsSchema);
  const {
    data: friend,
    status,
    error,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    refetch,
    fetchNextPage,
  } = useInfiniteQuery(useGetFriendInfiniteQueryOptions({ friendId }));

  const shouldFetchNextPage =
    status === 'success' && friend == null && hasNextPage && !isFetching && !isFetchNextPageError;

  useEffect(() => {
    if (shouldFetchNextPage) {
      // 실패는 조회 캐시가 보고하고 isFetchNextPageError가 오류 화면을 연다
      fetchNextPage({ cancelRefetch: false }).catch(noop);
    }
  }, [shouldFetchNextPage, fetchNextPage]);

  return match({ friend, status, isFetchNextPageError, hasNextPage })
    .returnType<RouteFriend>()
    .with({ friend: P.nonNullable }, ({ friend: found }) => ({ status: 'ready', friend: found }))
    .with({ status: 'pending' }, () => ({ status: 'loading' }))
    .with({ isFetchNextPageError: true }, () => ({
      status: 'error',
      error,
      reset: () => fetchNextPage({ cancelRefetch: false }).catch(noop),
    }))
    .with({ status: 'error' }, () => ({
      status: 'error',
      error,
      reset: () => refetch().catch(noop),
    }))
    .with({ hasNextPage: true }, () => ({ status: 'loading' }))
    .otherwise(() => ({ status: 'missing' }));
}
