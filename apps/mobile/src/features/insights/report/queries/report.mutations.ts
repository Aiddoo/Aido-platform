import { useReportApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { markAiDataSharingConsentRequired } from '@src/features/identity/consent/queries/consent-cache';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import { getFirstReportFailure } from '../domains/report.error';
import { invalidateReportStatusAndLists, setReportInCache } from './report-cache';
import { REPORT_MUTATION_KEYS } from './report-mutation-keys';

export function useCreateFirstReportMutationOptions() {
  const reportApi = useReportApi();
  const queryClient = useQueryClient();

  return mutationOptions({
    mutationKey: REPORT_MUTATION_KEYS.createFirstReport(),
    // 버튼이 응답까지 돈다. 오프라인에 멈춰 두면 연결되는 순간 몰래 보내므로 바로 실패해 안내한다
    networkMode: 'always',
    mutationFn: async () => unwrap(await reportApi.createFirstReport()),
    onSuccess: (report) => {
      setReportInCache(queryClient, report);
    },
    onError: (error) => {
      if (isAiDataSharingConsentRequiredError(error)) {
        markAiDataSharingConsentRequired(queryClient);
      }
    },
    // 끊기거나 504로 끝난 요청도 서버가 만들었을 수 있어 실패해도 상태를 다시 읽는다. 오프라인이면 오래 걸려 기다리지 않는다
    onSettled: () => {
      invalidateReportStatusAndLists(queryClient);
    },
    meta: {
      errorFeedback: {
        feature: 'ai',
        fallbackKey: 'ai:report.first.createFailed',
        // 까닭과 기회가 남는지는 버튼 위에 적는다
        isHandledByFeature: (error) => getFirstReportFailure(error) !== 'unknown',
      },
    },
  });
}
