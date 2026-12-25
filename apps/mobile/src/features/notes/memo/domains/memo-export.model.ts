import { z } from 'zod';

import { type MemoDraft, memoDraftSchema, MemoDraftPolicy } from './memo-draft.model';
import { type Memo, memoSchema } from './memo.model';

/** 한 번에 내보내는 글. 저장한 메모와 저장하지 않은 글을 나눠 담는다 */
const memoExportSchema = z.object({
  memos: z.array(memoSchema),
  unsavedDrafts: z.array(memoDraftSchema),
});
export type MemoExport = z.infer<typeof memoExportSchema>;

export function createMemoExport(memos: readonly Memo[], drafts: readonly MemoDraft[]): MemoExport {
  return {
    memos: [...memos],
    unsavedDrafts: drafts.filter((draft) => MemoDraftPolicy.isUnsaved(draft, memos)),
  };
}

export const MemoExportPolicy = {
  isEmpty(memoExport: MemoExport): boolean {
    return memoExport.memos.length === 0 && memoExport.unsavedDrafts.length === 0;
  },
};
