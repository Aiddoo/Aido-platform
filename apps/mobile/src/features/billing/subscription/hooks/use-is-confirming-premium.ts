import { SECOND_MS } from '@src/shared/constants/time-units';
import { getNowInstant } from '@src/shared/date/clock';
import { useMutationState, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { EntitlementPolicy, type EntitlementSnapshot } from '../domains/entitlement.model';
import {
  getEntitlementsRefetchIntervalMs,
  useGetEntitlementsQueryOptions,
} from '../queries/entitlement.queries';
import { SUBSCRIPTION_MUTATION_KEYS } from '../queries/subscription-mutation-keys';

/** 결제가 서버에 늦게 닿는 동안 다시 묻는 간격 */
const CONFIRM_INTERVAL_MS = 3 * SECOND_MS;

const purchaseSchema = z.object({ isReflected: z.boolean() });

/**
 * 구독했는데 서버가 아직 모르거나, 저장해 둔 프리미엄이 지금도 맞는지 받는 중이다.
 * 결제가 늦게 닿으면 쓰는 화면이 떠 있는 동안 한도를 자주 다시 받는다
 */
export function useIsConfirmingPremium(): boolean {
  const isPurchaseUnreflected =
    useMutationState({
      filters: { mutationKey: SUBSCRIPTION_MUTATION_KEYS.purchase(), status: 'success' },
      select: ({ state }) => purchaseSchema.safeParse(state.data).data?.isReflected,
    }).at(-1) === false;
  const isAwaitingPremium = (snapshot: EntitlementSnapshot) =>
    isPurchaseUnreflected && !EntitlementPolicy.hasFullAccess(snapshot);
  const { data: snapshot, isFetching } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    refetchInterval: ({ state: { data } }) => {
      if (data == null) {
        return false;
      }
      return isAwaitingPremium(data)
        ? CONFIRM_INTERVAL_MS
        : getEntitlementsRefetchIntervalMs(data, getNowInstant());
    },
  });

  if (snapshot == null) {
    return false;
  }
  return isAwaitingPremium(snapshot) || (EntitlementPolicy.hasFullAccess(snapshot) && isFetching);
}
