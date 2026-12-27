import type { DraftService } from '@src/shared/draft/draft.service';

import { type MemoDraft, memoDraftSchema } from '../domains/memo-draft.model';

/** 출시된 앱이 초안을 저장한 이름이다. 바꾸면 업데이트 전에 쓰던 글을 찾지 못한다 */
const MEMO_DRAFT_SCOPE = 'memo';

export function findMemoDrafts(
  drafts: Pick<DraftService, 'restoreAll'>,
  accountId: string,
): MemoDraft[] {
  return drafts.restoreAll({
    ownerId: accountId,
    scope: MEMO_DRAFT_SCOPE,
    schema: memoDraftSchema,
  });
}
