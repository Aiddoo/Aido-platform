import { useInfiniteQuery } from '@tanstack/react-query';

import { useGetReceivedRequestCountInfiniteQueryOptions } from '../queries/friend.queries';

/** 답을 기다리는 받은 요청 수. 받기 전이나 실패하면 0으로 두어 화면을 막지 않는다 */
export function useReceivedRequestCount(): number {
  const { data: requestCount = 0 } = useInfiniteQuery(
    useGetReceivedRequestCountInfiniteQueryOptions(),
  );

  return requestCount;
}
