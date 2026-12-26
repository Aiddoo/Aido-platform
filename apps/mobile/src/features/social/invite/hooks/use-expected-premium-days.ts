import { UserPolicy } from '@src/features/identity/user/domains/user.model';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useSuspenseQueries } from '@tanstack/react-query';

import type { InviteCode } from '../domains/invite-code.model';
import { InviteRewardProgramPolicy } from '../domains/invite-reward-program.model';
import { useGetInvitePreviewQueryOptions } from '../queries/invite.queries';

/** 로그인한 내가 이 초대를 수락하면 받을 프리미엄 일수. 이미 쓰던 계정이면 0이고 최종 판정은 서버다. 카드와 버튼이 같은 답을 말한다 */
export function useExpectedPremiumDays({ inviteCode }: { inviteCode: InviteCode }): number {
  // 내 초대 정보(GET /v1/invites/me)는 처음 부르면 내 코드를 만들어 여기서 읽지 않는다
  const [{ data: preview }, { data: me }] = useSuspenseQueries({
    queries: [useGetInvitePreviewQueryOptions({ inviteCode }), useGetMeQueryOptions()],
  });
  const now = useMinuteNow();

  return UserPolicy.isInviteRewardExpected(me, now)
    ? InviteRewardProgramPolicy.getInviteePremiumDays(preview.rewardProgram)
    : 0;
}
