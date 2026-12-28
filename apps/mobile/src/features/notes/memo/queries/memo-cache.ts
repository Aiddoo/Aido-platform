import type { QueryClient } from '@tanstack/react-query';

import { MEMO_MUTATION_KEYS } from './memo-mutation-keys';
import { MEMO_QUERY_KEYS } from './memo-query-keys';

export function invalidateMemos(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: MEMO_QUERY_KEYS.all });
}

export const memoExportFilter = {
  mutationKey: MEMO_MUTATION_KEYS.exportMemos(),
  exact: true,
} as const;

export function isMemoExportPending(queryClient: QueryClient): boolean {
  return queryClient.isMutating(memoExportFilter) > 0;
}
