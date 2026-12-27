import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useGetTodoOverviewQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { ActivationPolicy } from '../domains/activation.model';
import { selectActivationTodoRecord } from '../queries/activation.queries';
import { activationProgressStoredValue } from '../schemas/activation-progress-storage.schema';

function isFirstAttempt({ isLoading, failureCount }: UseQueryResult<unknown>): boolean {
  return isLoading && failureCount === 0;
}

interface ActivationChecklistState {
  steps: ReturnType<typeof ActivationPolicy.getChecklistSteps>;
  isVisible: boolean;
  /** 보일지 정하려고 계정이나 할 일 기록을 처음 읽는 중이다. 연결이 없어 멈췄거나 한 번 실패했으면 더 기다리지 않는다 */
  isDeciding: boolean;
}

/** 가입 첫 주에 보이는 시작 체크리스트의 진행 */
export function useActivationChecklist(): ActivationChecklistState {
  const isAuthenticated = useAuthStatus() === 'authenticated';
  const userQuery = useQuery({ ...useGetMeQueryOptions(), enabled: isAuthenticated });
  const user = userQuery.data;
  // 진행은 기기 저장소가 원본이다. 할 일 저장이 기록하면 구독으로 바로 따라간다
  const [progress] = useStoredValue(
    activationProgressStoredValue,
    isAuthenticated ? user?.id : undefined,
  );
  const now = useMinuteNow();
  const isActivationPending =
    isAuthenticated &&
    user != null &&
    ActivationPolicy.isActivationPending(progress, { signedUpAt: user.createdAt, now });
  // 재설치·다른 기기에서도 같은 진행을 보이도록 서버의 할 일 기록을 함께 본다. 대상 사용자에게만 부른다
  const todoRecordQuery = useQuery({
    ...useGetTodoOverviewQueryOptions(),
    select: selectActivationTodoRecord,
    enabled: isActivationPending,
  });
  const todoRecord = todoRecordQuery.data ?? null;
  // 끝낸 사용자에게 카드가 잠깐 보였다 사라지지 않게 서버 기록을 읽은 뒤 띄우고, 실패하면 기기 기록이 있을 때만 띄운다.
  // 실패 뒤 다른 화면이 다시 읽는 동안 isError가 풀려 카드가 접혔다 펴지지 않게 한 번 끝났는지로 가른다
  const hasSettledTodoRecord = todoRecordQuery.isFetched;

  return {
    steps: ActivationPolicy.getChecklistSteps(progress, todoRecord),
    isVisible:
      isActivationPending &&
      hasSettledTodoRecord &&
      ActivationPolicy.hasKnownProgress(progress, todoRecord) &&
      !ActivationPolicy.hasFinishedRequiredSteps(progress, todoRecord),
    isDeciding: isFirstAttempt(userQuery) || isFirstAttempt(todoRecordQuery),
  };
}
