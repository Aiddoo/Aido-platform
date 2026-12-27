import type { QueryClient } from '@tanstack/react-query';

import type { AiReport } from '../domains/report.model';
import { REPORT_QUERY_KEYS } from './report-query-keys';

export function refreshReports(queryClient: QueryClient) {
  return Promise.all([
    queryClient.refetchQueries({ queryKey: REPORT_QUERY_KEYS.status(), type: 'active' }),
    queryClient.refetchQueries({ queryKey: REPORT_QUERY_KEYS.lists(), type: 'active' }),
  ]);
}

export function setReportInCache(queryClient: QueryClient, report: AiReport) {
  queryClient.setQueryData(REPORT_QUERY_KEYS.detail({ reportId: report.id }), report);
}

/** 첫 리포트가 생겼거나 생겼을 수 있다. 상태와 목록이 바뀐다 */
export function invalidateReportStatusAndLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: REPORT_QUERY_KEYS.status() }),
    queryClient.invalidateQueries({ queryKey: REPORT_QUERY_KEYS.lists() }),
  ]);
}
