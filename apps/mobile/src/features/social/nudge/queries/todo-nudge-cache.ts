import type { NudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import { mapInfiniteItems, selectPageItems } from '@src/shared/query/cursor-page';
import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';

import type { NudgeInteraction } from '../domains/nudge-interaction.model';
import { TODO_NUDGE_QUERY_KEYS } from './todo-nudge-query-keys';

export function setNudgeInteractionInCache(queryClient: QueryClient, nudge: NudgeInteraction) {
  queryClient.setQueryData(TODO_NUDGE_QUERY_KEYS.interaction({ nudgeId: nudge.id }), nudge);
}

export function invalidateNudgeInteraction(
  queryClient: QueryClient,
  { nudgeId }: { nudgeId: number },
) {
  return queryClient.invalidateQueries({
    queryKey: TODO_NUDGE_QUERY_KEYS.interaction({ nudgeId }),
  });
}

/** 받은·보낸 콕 목록과 답장 가능 여부. 상세는 응답으로 쓰거나 그 화면 쿼리가 맡는다 */
export function invalidateNudgeInteractionLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: TODO_NUDGE_QUERY_KEYS.interactionLists() }),
    queryClient.invalidateQueries({ queryKey: TODO_NUDGE_QUERY_KEYS.interactionAvailability() }),
  ]);
}

/** 콕 답장·감사 전부(목록·상세·감사 미리보기). 콕 알림이 오면 무엇이 바뀌었는지 몰라 넓게 받는다 */
export function invalidateNudgeInteractions(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: TODO_NUDGE_QUERY_KEYS.interactions() });
}

/** `meta.refreshOnRemindNudge`를 단 목록이 지키는 모양 */
type NudgeReceiverPages = InfiniteData<{
  items: { id: string; remindNudgeAvailability: NudgeAvailability }[];
}>;

/** 조회 옵션이 `meta.refreshOnRemindNudge`로 사람마다 콕 상태를 싣는다고 밝힌 목록 */
function isRemindNudgeQuery(query: Pick<Query, 'meta'>) {
  return query.meta?.refreshOnRemindNudge === true;
}

/** 받는 중이던 목록이 방금 바꾼 상태를 옛 값으로 덮지 않게 멈춘다 */
export function cancelRemindNudgeLists(queryClient: QueryClient) {
  return queryClient.cancelQueries({ predicate: isRemindNudgeQuery });
}

/** 콕 상태를 싣는 모든 목록에서 그 사람의 상태만 바꾸고, 바꾸기 전 상태를 돌려준다 */
export function setRemindNudgeInCache(
  queryClient: QueryClient,
  {
    userId,
    remindNudgeAvailability,
  }: { userId: string; remindNudgeAvailability: NudgeAvailability },
): NudgeAvailability | null {
  const lists = queryClient.getQueriesData<NudgeReceiverPages>({ predicate: isRemindNudgeQuery });
  const receiver = lists
    .flatMap(([, pages]) => (pages == null ? [] : selectPageItems(pages)))
    .find((user) => user.id === userId);

  queryClient.setQueriesData<NudgeReceiverPages>({ predicate: isRemindNudgeQuery }, (pages) =>
    pages == null
      ? pages
      : mapInfiniteItems(pages, (user) =>
          user.id === userId ? { ...user, remindNudgeAvailability } : user,
        ),
  );
  return receiver?.remindNudgeAvailability ?? null;
}

/** 콕을 보내거나 거절된 뒤, 날이 바뀐 뒤 사람 목록의 콕 상태를 서버 값으로 맞춘다 */
export function invalidateRemindNudgeLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ predicate: isRemindNudgeQuery });
}

/** 당겨서 새로고침. 화면에 붙은 콕 조회(보낸·받은 콕, 답장)만 다시 받는다 */
export function refreshNudges(queryClient: QueryClient) {
  return queryClient.refetchQueries({ queryKey: TODO_NUDGE_QUERY_KEYS.all, type: 'active' });
}
