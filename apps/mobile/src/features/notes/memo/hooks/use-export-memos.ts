import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useMutation } from '@tanstack/react-query';

import { useExportMemosMutationOptions } from '../queries/memo.mutations';
import { formatMemoExport } from '../utils/memo-export.view-model';

/** 안내 카드와 마이의 줄이 같은 내보내기를 쓴다. 공유 시트가 떠 있는 동안의 누름은 무시한다 */
export function useExportMemos() {
  const accountId = useMyAccountId();
  const context = useDateFormatContext();
  const exporting = useMutation(
    useExportMemosMutationOptions({
      formatDocument: (memoExport) =>
        formatMemoExport(memoExport, { exportedAt: getNowInstant(), context }),
    }),
  );

  // isPending은 다시 그린 뒤에야 바뀌어 그 전의 연타는 한 번 누름으로 접는다
  const exportMemos = useSingleTap(() => {
    if (accountId != null && !exporting.isPending) {
      exporting.mutate({ accountId });
    }
  });

  return [exportMemos, exporting.isPending] as const;
}
