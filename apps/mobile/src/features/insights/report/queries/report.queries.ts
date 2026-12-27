import { useReportApi } from '@src/bootstrap/providers/di-context';
import type { ApiError } from '@src/core/errors/api-error';
import { type Result, unwrap } from '@src/core/errors/result';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import {
  getNowInstant,
  millisecondsUntilNextLocalMidnight,
  readLocalDateState,
} from '@src/shared/date/clock';
import { getNextCursor, selectPageItems } from '@src/shared/query/cursor-page';
import { infiniteQueryOptions, type QueryClient, queryOptions } from '@tanstack/react-query';

import { isReportPremiumRequiredError } from '../domains/report.error';
import type { ReportType } from '../domains/report.model';
import { REPORT_QUERY_KEYS } from './report-query-keys';

const FIRST_PAGE_CURSOR: number | undefined = undefined;

/** 프리미엄으로 알고 물었는데 막혔으면 권한 스냅샷이 늦은 것이다. 다시 받아야 화면과 페이월이 무료 모양으로 바뀐다 */
async function unwrapReport<T>(result: Result<T, ApiError>, queryClient: QueryClient): Promise<T> {
  if (!result.ok && isReportPremiumRequiredError(result.error)) {
    await invalidateEntitlements(queryClient);
  }
  return unwrap(result);
}

export function useGetReportsInfiniteQueryOptions({ type }: { type: ReportType }) {
  const reportApi = useReportApi();

  return infiniteQueryOptions({
    queryKey: REPORT_QUERY_KEYS.list({ type }),
    queryFn: async ({ pageParam, signal, client }) =>
      unwrapReport(await reportApi.getReports({ type, cursor: pageParam }, signal), client),
    initialPageParam: FIRST_PAGE_CURSOR,
    getNextPageParam: getNextCursor,
    select: selectPageItems,
    meta: { refreshOnPremiumChange: true },
  });
}

export function useGetReportStatusQueryOptions() {
  const reportApi = useReportApi();

  return queryOptions({
    queryKey: REPORT_QUERY_KEYS.status(),
    queryFn: async ({ signal, client }) =>
      unwrapReport(await reportApi.getReportStatus(signal), client),
    // 화면을 켜 둔 채 월요일이 되면 "지난주"가 바뀐다. 아직 만들 수 없을 때만 날이 바뀌는 순간에 다시 묻는다
    refetchInterval: ({ state: { data: status } }) =>
      status?.firstReport.state === 'noTodosLastWeek'
        ? millisecondsUntilNextLocalMidnight(getNowInstant(), readLocalDateState().currentTimezone)
        : false,
    // 지난주 날짜에 할 일을 적거나 지우면 첫 리포트를 만들 수 있는지가 달라진다
    meta: { refreshOnPremiumChange: true, refreshOnTodoChange: true },
  });
}

export function useGetReportDetailQueryOptions({ reportId }: { reportId: number }) {
  const reportApi = useReportApi();

  return queryOptions({
    queryKey: REPORT_QUERY_KEYS.detail({ reportId }),
    queryFn: async ({ signal, client }) =>
      unwrapReport(await reportApi.getReportById(reportId, signal), client),
    // 서버가 기간마다 한 번 만들고 고치지 않는다. 'static'은 구독이 바뀔 때의 무효화까지 막아 Infinity로 둔다
    staleTime: Infinity,
    meta: { refreshOnPremiumChange: true },
  });
}
