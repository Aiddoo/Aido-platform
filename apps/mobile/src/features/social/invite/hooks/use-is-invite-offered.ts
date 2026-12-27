import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import {
  selectIsDayComplete,
  useGetTodoSummaryQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery } from '@tanstack/react-query';

import { useGetInviteAvailabilityQueryOptions } from '../queries/invite.queries';
import { allDoneBannerStoredValue } from '../schemas/all-done-banner-storage.schema';

interface UseIsInviteOfferedOptions {
  /** 앞 차례의 안내가 없다고 정해졌다. 그 전에는 묻지 않고 답도 null이다 */
  isEnabled: boolean;
}

/** 오늘 할 일을 다 끝낸 순간에 친구 초대를 권한다. 정하는 동안은 null이고, 읽지 못하면 권하지 않는다 */
export function useIsInviteOffered({ isEnabled }: UseIsInviteOfferedOptions): boolean | null {
  const accountId = useMyAccountId();
  const todayKey = useTodayKey();
  // 닫은 날은 저장소가 원본이다. 저장 값을 구독해 다른 화면에서 닫아도 따라간다
  const [dismissedOn] = useStoredValue(allDoneBannerStoredValue, accountId);
  const availabilityQuery = useQuery({
    ...useGetInviteAvailabilityQueryOptions(),
    enabled: isEnabled,
    throwOnError: false,
  });
  const summaryOptions = useGetTodoSummaryQueryOptions({ date: todayKey, userId: accountId });
  const completeQuery = useQuery({
    ...summaryOptions,
    enabled: isEnabled ? summaryOptions.enabled : false,
    select: selectIsDayComplete,
  });

  if (!isEnabled || !availabilityQuery.isFetched) {
    return null;
  }
  if (availabilityQuery.data !== true || dismissedOn === todayKey) {
    return false;
  }
  return completeQuery.isFetched ? completeQuery.data === true : null;
}
