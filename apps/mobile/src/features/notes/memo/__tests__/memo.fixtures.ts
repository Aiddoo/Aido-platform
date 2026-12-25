import { memoSchema as memoDtoSchema } from '@aido/api/contracts/memo/v1';
import { defineFixture } from '@src/testing/fixture';

import { memoSchema } from '../domains/memo.model';

export const createMemo = defineFixture(memoSchema, {
  id: 1,
  content: '장보기',
  isPinned: false,
  createdAt: '2026-11-06T00:00:00.000Z',
  updatedAt: '2026-11-06T00:00:00.000Z',
});

export const createMemoDto = defineFixture(memoDtoSchema, {
  id: 1,
  userId: 'clz7x5p8k0001qz0z8z8z8z8z',
  content: '장보기',
  isPinned: false,
  sortOrder: 0,
  createdAt: '2026-11-06T00:00:00.000Z',
  updatedAt: '2026-11-06T00:00:00.000Z',
});

/** 메모 목록 응답 한 쪽. `nextCursor`가 있으면 다음 쪽이 남았다 */
export function createMemoListDto(
  items: ReturnType<typeof createMemoDto>[],
  { nextCursor = null }: { nextCursor?: number | null } = {},
) {
  return {
    items,
    pagination: { nextCursor, hasNext: nextCursor != null, size: 200 },
  };
}
