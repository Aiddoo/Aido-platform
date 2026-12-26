import { useMemoExportService } from '@src/bootstrap/providers/di-context';
import { useTrack } from '@src/shared/analytics';
import { t } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { match } from 'ts-pattern';

import type { MemoExport } from '../domains/memo-export.model';
import { invalidateMemos } from './memo-cache';
import { MEMO_MUTATION_KEYS } from './memo-mutation-keys';

interface ExportMemosMutationOptionsInput {
  /** 받은 메모를 파일에 적을 글로 바꾼다 */
  formatDocument: (memoExport: MemoExport) => string;
}

export function useExportMemosMutationOptions({ formatDocument }: ExportMemosMutationOptionsInput) {
  const memoExportService = useMemoExportService();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: MEMO_MUTATION_KEYS.exportMemos(),
    // 오프라인에 멈춰 두면 연결되는 순간 공유 시트가 갑자기 뜬다. 바로 실패해 이유를 알린다
    networkMode: 'always',
    mutationFn: ({ accountId }: { accountId: string }) =>
      memoExportService.exportMemos({
        accountId,
        formatDocument,
        dialogTitle: t('memo:export.action'),
      }),
    onSuccess: (result) =>
      match(result)
        .with({ status: 'opened' }, ({ memoCount }) =>
          trackEvent('memo_export_opened', { memo_count: memoCount }),
        )
        .with({ status: 'empty' }, () => {
          toast.warning(t('memo:export.empty'));
          // 다른 기기에서 모두 지웠다. 내보내기 줄과 안내도 사라지게 다시 묻는다
          return invalidateMemos(queryClient);
        })
        .with({ status: 'unsupported' }, () => toast.warning(t('common:share.unsupported')))
        .with({ status: 'signed-out' }, noop)
        .exhaustive(),
    meta: { errorFeedback: { feature: 'memo', fallbackKey: 'memo:export.failed' } },
  });
}
