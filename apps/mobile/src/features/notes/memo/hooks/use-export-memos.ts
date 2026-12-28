import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';

import { isMemoExportPending, memoExportFilter } from '../queries/memo-cache';
import { useExportMemosMutationOptions } from '../queries/memo.mutations';
import { formatMemoExport } from '../utils/memo-export.view-model';

/** 안내 카드와 마이의 줄이 같은 내보내기를 쓴다. 공유 시트가 떠 있는 동안의 누름은 무시한다 */
export function useExportMemos() {
  const accountId = useMyAccountId();
  const context = useDateFormatContext();
  const queryClient = useQueryClient();
  const isExporting = useIsMutating(memoExportFilter) > 0;
  const { mutate } = useMutation(
    useExportMemosMutationOptions({
      formatDocument: (memoExport) =>
        formatMemoExport(memoExport, { exportedAt: getNowInstant(), context }),
    }),
  );

  // 같은 프레임에 다른 진입점에서 눌러도 이미 열리는 공유 시트와 겹치지 않게 한다.
  const exportMemos = useSingleTap(() => {
    if (accountId != null && !isMemoExportPending(queryClient)) {
      mutate({ accountId });
    }
  });

  return [exportMemos, isExporting] as const;
}
