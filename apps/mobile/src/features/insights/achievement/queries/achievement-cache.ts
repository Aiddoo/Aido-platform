import type { QueryClient } from '@tanstack/react-query';

import { ACHIEVEMENT_QUERY_KEYS } from './achievement-query-keys';

export function invalidateWeeklyAchievements(queryClient: QueryClient, { year }: { year: number }) {
  return queryClient.invalidateQueries({ queryKey: ACHIEVEMENT_QUERY_KEYS.weeklyList({ year }) });
}

/** 새해 첫 기록이 생기면 기록 있는 연도가 늘어 배지 화면이 새해로 넘어간다 */
export function refreshWeeklyAchievements(queryClient: QueryClient) {
  return Promise.all([
    queryClient.refetchQueries({ queryKey: ACHIEVEMENT_QUERY_KEYS.weeklyLists(), type: 'active' }),
    queryClient.refetchQueries({ queryKey: ACHIEVEMENT_QUERY_KEYS.weeklyYears(), type: 'active' }),
  ]);
}

/** 실패한 채 남은 주간 기록을 지운다. 남아 있으면 프리페치가 건너뛰고, 다시 그린 추세가 받지도 않고 지난 오류를 던진다 */
export function removeFailedWeeklyAchievements(queryClient: QueryClient) {
  queryClient.removeQueries({
    queryKey: ACHIEVEMENT_QUERY_KEYS.weeklyLists(),
    type: 'inactive',
    predicate: (query) => query.state.status === 'error',
  });
}
