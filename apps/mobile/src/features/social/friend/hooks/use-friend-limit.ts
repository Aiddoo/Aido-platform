import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { isFriendLimitReached } from '../domains/friend.model';
import { useGetFriendsInfiniteQueryOptions } from '../queries/friend.queries';

/** 친구를 몇 명까지 둘 수 있고 다 찼는지. 둘 중 하나를 못 읽으면 막지 않고 서버에 맡긴다 */
export function useFriendLimit() {
  const { data: entitlements } = useQuery(useGetEntitlementsQueryOptions());
  const { data: friends } = useInfiniteQuery(useGetFriendsInfiniteQueryOptions());
  const limit = entitlements == null ? null : EntitlementPolicy.findLimit(entitlements, 'FRIEND');

  return {
    limit,
    isReached: friends != null && isFriendLimitReached({ friendCount: friends.totalCount, limit }),
  };
}
