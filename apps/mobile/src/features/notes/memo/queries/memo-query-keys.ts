import { queryOptions } from '@tanstack/react-query';

import type { MemoPage } from '../domains/memo.model';

export const MEMO_QUERY_KEYS = {
  all: ['memo'] as const,
  /** 메모가 있는지 알 만큼만 받은 첫 쪽 */
  firstPage: () =>
    queryOptions<MemoPage>({ queryKey: [...MEMO_QUERY_KEYS.all, 'first-page'] }).queryKey,
} as const;
