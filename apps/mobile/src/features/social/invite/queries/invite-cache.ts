import { invalidateMe } from '@src/features/identity/user/queries/user-cache';
import type { Query, QueryClient } from '@tanstack/react-query';

import type { InviteCode } from '../domains/invite-code.model';
import type { InvitePreview } from '../domains/invite-preview.model';
import type { RedemptionResult } from '../domains/invite-redemption.model';
import type { Invite } from '../domains/invite.model';
import { INVITE_QUERY_KEYS } from './invite-query-keys';

/** 코드 확인에서 받은 미리보기를 초대 카드가 다시 부르지 않게 둔다 */
export function setInvitePreviewInCache(
  queryClient: QueryClient,
  { inviteCode, preview }: { inviteCode: InviteCode; preview: InvitePreview },
) {
  queryClient.setQueryData(INVITE_QUERY_KEYS.preview({ inviteCode }), preview);
}

/** 링크를 새로 만들면 서버가 돌려준 요약으로 바로 바꾸고(다시 불러올 때 깜빡이지 않게), 이전 코드 미리보기는 버린다 */
export function setMyInviteInCache(queryClient: QueryClient, myInvite: Invite) {
  queryClient.setQueryData(INVITE_QUERY_KEYS.me(), myInvite);
  queryClient.removeQueries({ queryKey: INVITE_QUERY_KEYS.previews() });
}

/** 조회 옵션이 `meta.refreshOnInviteChange`로 초대로 친구가 되면 달라진다고 밝힌 쿼리 */
function isInviteDependentQuery(query: Pick<Query, 'meta'>) {
  return query.meta?.refreshOnInviteChange === true;
}

function invalidateInvite(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: INVITE_QUERY_KEYS.me() }),
    queryClient.invalidateQueries({ queryKey: INVITE_QUERY_KEYS.inviteeLists() }),
  ]);
}

/** 당겨서 새로고침. 화면에 붙은 초대 요약·초대한 친구 목록만 다시 받는다 */
export function refreshInvite(queryClient: QueryClient) {
  return Promise.all([
    queryClient.refetchQueries({ queryKey: INVITE_QUERY_KEYS.me(), type: 'active' }),
    queryClient.refetchQueries({ queryKey: INVITE_QUERY_KEYS.inviteeLists(), type: 'active' }),
  ]);
}

/** 수락하면 친구·친구 요청과 프리미엄(보상 기간)이 함께 바뀌고, 쓴 코드의 미리보기는 더 필요 없다 */
export function invalidateAfterRedeem(
  queryClient: QueryClient,
  { inviteCode }: { inviteCode: InviteCode },
) {
  queryClient.removeQueries({ queryKey: INVITE_QUERY_KEYS.preview({ inviteCode }) });
  return Promise.all([
    queryClient.invalidateQueries({ predicate: isInviteDependentQuery }),
    invalidateMe(queryClient),
  ]);
}

/** 환영 시트가 서버를 다시 부르지 않고 방금 받은 수락 결과를 읽게 남긴다 */
export function setRedemptionResultInCache(queryClient: QueryClient, result: RedemptionResult) {
  queryClient.setQueryData(
    INVITE_QUERY_KEYS.redemption({ inviterId: result.inviter.userId }),
    result,
  );
}

/** 서버가 초대가 꺼졌다고 답하면 진입점이 숨도록 사용 가능 여부를 다시 받는다 */
export function invalidateInviteAvailability(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: INVITE_QUERY_KEYS.availability() });
}

export async function invalidateOnInviteNotification(queryClient: QueryClient) {
  await Promise.all([
    invalidateInvite(queryClient),
    queryClient.invalidateQueries({ predicate: isInviteDependentQuery }),
    invalidateMe(queryClient),
  ]);
}
