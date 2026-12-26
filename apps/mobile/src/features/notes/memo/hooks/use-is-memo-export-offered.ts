import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useStoredValue } from '@src/shared/storage/use-stored-value';

import { memoExportNoticeStoredValue } from '../schemas/memo-export-notice-storage.schema';
import { useHasExportableMemo } from './use-has-exportable-memo';

/** 메모가 있던 사람에게 메모 탭이 없어진 것을 알릴지. 정하는 동안은 null이고, 닫은 계정에서는 서버에 묻지 않는다 */
export function useIsMemoExportOffered(): boolean | null {
  const accountId = useMyAccountId();
  const [dismissed] = useStoredValue(memoExportNoticeStoredValue, accountId);

  return useHasExportableMemo({ isEnabled: dismissed == null });
}
