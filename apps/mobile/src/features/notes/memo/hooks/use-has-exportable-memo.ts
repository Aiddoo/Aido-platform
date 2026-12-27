import { useDraftService } from '@src/bootstrap/providers/di-context';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useQuery } from '@tanstack/react-query';

import { MemoDraftPolicy } from '../domains/memo-draft.model';
import { selectHasMemo, useGetFirstMemoPageQueryOptions } from '../queries/memo.queries';
import { findMemoDrafts } from '../utils/memo-draft';

interface UseHasExportableMemoOptions {
  /** 답을 쓰지 않을 때 꺼서 서버에 묻지 않는다 */
  isEnabled?: boolean;
}

/** 저장한 메모나 이 기기에 남은 쓰다 만 글이 있는지. 묻는 동안은 null이고, 묻지 못했으면 기기의 글만 본다 */
export function useHasExportableMemo({ isEnabled = true }: UseHasExportableMemoOptions = {}):
  | boolean
  | null {
  const accountId = useMyAccountId();
  const drafts = useDraftService();
  const { data: hasMemo = false, isFetched } = useQuery({
    ...useGetFirstMemoPageQueryOptions(),
    enabled: isEnabled && accountId != null,
    throwOnError: false,
    select: selectHasMemo,
  });
  if (!isEnabled) {
    return false;
  }
  if (accountId == null) {
    return null;
  }

  // 이 앱은 메모 초안을 새로 쓰지 않아 구독하지 않는다
  const hasDraft = findMemoDrafts(drafts, accountId).some((draft) =>
    MemoDraftPolicy.hasContent(draft),
  );
  if (hasDraft || hasMemo) {
    return true;
  }
  // 한 번 끝났는지로 가른다. 실패했거나 연결이 돌아와 다시 묻는 동안 답이 null로 돌아가지 않는다
  return isFetched ? false : null;
}
