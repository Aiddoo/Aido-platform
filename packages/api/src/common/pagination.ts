import { z } from "zod";

import { PAGE_SIZE } from "../vocabulary/pagination.constants.js";

interface CursorPageDescriptions {
  readonly items: string;
  readonly pagination: string;
}

/**
 * 표준 커서 목록 `{ items, pagination: { nextCursor, hasNext, size } }`. 새 목록 endpoint는 이 모양만 쓴다.
 * 설명은 Swagger 문서라 기존 계약을 옮길 때 그 계약의 문구를 그대로 넘긴다.
 */
export function cursorPageSchema<TItem extends z.ZodType, TCursor extends z.ZodType>(
  item: TItem,
  cursor: TCursor,
  descriptions?: CursorPageDescriptions,
) {
  const items = z.array(item);
  const pagination = z.object({
    nextCursor: cursor.nullable(),
    hasNext: z.boolean(),
    size: z.number(),
  });

  return z.object({
    items: descriptions == null ? items : items.meta({ description: descriptions.items }),
    pagination:
      descriptions == null ? pagination : pagination.meta({ description: descriptions.pagination }),
  });
}

/** 표준 커서 목록의 요청 `{ cursor?, size }`. 새 목록 요청은 이 두 칸을 펼쳐 쓴다. */
export function cursorPageQuerySchema<TCursor extends z.ZodType>(cursor: TCursor) {
  return z.object({
    cursor: cursor.optional(),
    size: z.coerce
      .number()
      .int()
      .min(1, "페이지 크기는 1 이상이어야 합니다")
      .max(PAGE_SIZE.MAX, `페이지 크기는 ${PAGE_SIZE.MAX} 이하여야 합니다`)
      .default(PAGE_SIZE.DEFAULT)
      .meta({ description: `페이지 크기 (1-${PAGE_SIZE.MAX}, 기본값: ${PAGE_SIZE.DEFAULT})` }),
  });
}
