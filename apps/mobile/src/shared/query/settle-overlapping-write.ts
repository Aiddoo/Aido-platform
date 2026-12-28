import type { MutationKey, QueryClient, QueryKey } from '@tanstack/react-query';

import { interruptQueries } from './interrupt-queries';
import { isLastMutation } from './is-last-mutation';
import { invalidateAfterMutations } from './refetch-after-mutations';

interface OverlappingWriteTarget {
  /** 같은 캐시를 쓰는 변경 묶음 */
  mutationKey: MutationKey;
  /** 응답이 고치는 조회 하나 */
  queryKey: QueryKey;
}

interface SettleOverlappingWriteOptions extends OverlappingWriteTarget {
  /** `beginOverlappingWrite`가 돌려준 값 */
  needsRefetch: boolean;
  /** 혼자 끝난 마지막 변경의 응답을 캐시에 쓴다 */
  writeResponse: () => void;
}

/** 낙관적으로 쓰기 전에 `onMutate`에서 부른다. 다른 변경과 겹쳤거나 받던 조회를 멈췄으면 응답만으로 맞출 수 없어 true다 */
export async function beginOverlappingWrite(
  queryClient: QueryClient,
  { mutationKey, queryKey }: OverlappingWriteTarget,
): Promise<boolean> {
  const startedWithOthers = !isLastMutation(queryClient, mutationKey);
  const interruptedKeys = await interruptQueries(queryClient, { queryKey, exact: true });

  return startedWithOthers || interruptedKeys.length > 0;
}

/** 응답 순서는 서버 처리 순서와 다를 수 있어 앞서 끝난 응답은 낡음만 표시하고, 마지막 변경이 겹쳤으면 다시 받는다 */
export function settleOverlappingWrite(
  queryClient: QueryClient,
  { mutationKey, queryKey, needsRefetch, writeResponse }: SettleOverlappingWriteOptions,
): Promise<void> {
  if (
    !isLastMutation(queryClient, mutationKey) ||
    needsRefetch ||
    queryClient.getQueryState(queryKey)?.isInvalidated === true
  ) {
    return invalidateAfterMutations(queryClient, {
      mutationKeys: [mutationKey],
      queryKey,
      exact: true,
    });
  }
  writeResponse();
  return Promise.resolve();
}
