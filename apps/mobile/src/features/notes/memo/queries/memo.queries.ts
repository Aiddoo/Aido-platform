import { useMemoApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { queryOptions } from '@tanstack/react-query';

import type { MemoPage } from '../domains/memo.model';
import { MEMO_QUERY_KEYS } from './memo-query-keys';

export function selectHasMemo(page: MemoPage): boolean {
  return page.items.length > 0;
}

/** 내보낼 메모가 있는지만 본다. 글은 내보낼 때마다 새로 받는다 */
export function useGetFirstMemoPageQueryOptions() {
  const memoApi = useMemoApi();

  return queryOptions({
    queryKey: MEMO_QUERY_KEYS.firstPage(),
    queryFn: async ({ signal }) =>
      unwrap(await memoApi.getMemos({ cursor: undefined, size: 1 }, signal)),
  });
}
