import type { z } from 'zod';

import { type Memo, MemoPolicy, memoSchema } from './memo.model';

/** 1.19.x까지의 앱이 저장하지 않고 남긴 글. 새로 쓰던 메모와 고치던 메모가 모두 이 모양이다 */
export const memoDraftSchema = memoSchema.pick({ content: true });
export type MemoDraft = z.infer<typeof memoDraftSchema>;

export const MemoDraftPolicy = {
  hasContent(draft: MemoDraft): boolean {
    return draft.content.trim() !== '';
  },

  // 저장한 메모와 글이 같으면 이미 남아 있는 글이라 잃을 것이 없다
  isUnsaved(draft: MemoDraft, memos: readonly Memo[]): boolean {
    return (
      this.hasContent(draft) &&
      memos.every((memo) => MemoPolicy.hasContentChanged(memo, draft.content))
    );
  },
};
