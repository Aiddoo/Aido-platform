import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useQuery } from '@tanstack/react-query';

import type { RedemptionResult } from '../domains/invite-redemption.model';
import { useGetRedemptionResultQueryOptions } from '../queries/invite.queries';
import { inviteWelcomeParamsSchema } from '../schemas/invite-params.schema';

/** 방금 수락한 초대의 결과. 앱을 다시 켰거나 주소가 틀렸으면 남은 결과가 없어 null이다 */
export function useRedemptionResult(): RedemptionResult | null {
  const [{ friendId }] = useRouteParams(inviteWelcomeParamsSchema);
  const { data: redemption } = useQuery(
    useGetRedemptionResultQueryOptions({ inviterId: friendId }),
  );

  return redemption ?? null;
}
