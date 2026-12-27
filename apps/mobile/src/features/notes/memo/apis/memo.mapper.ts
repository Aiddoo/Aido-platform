import type { Memo as MemoDto, MemoListResponse } from '@aido/api/contracts/memo/v1';
import { toInstant } from '@src/shared/date/instant';
import { pick } from 'es-toolkit';

import type { Memo, MemoPage } from '../domains/memo.model';

function toMemo(dto: MemoDto): Memo {
  return {
    ...pick(dto, ['id', 'content', 'isPinned']),
    createdAt: toInstant(dto.createdAt),
    updatedAt: toInstant(dto.updatedAt),
  };
}

export function toMemoPage(dto: MemoListResponse): MemoPage {
  return {
    items: dto.items.map(toMemo),
    nextCursor: dto.pagination.hasNext ? dto.pagination.nextCursor : null,
  };
}
