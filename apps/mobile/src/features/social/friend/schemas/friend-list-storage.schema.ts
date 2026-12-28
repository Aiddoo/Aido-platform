import { isMatching, P } from 'ts-pattern';
import { z } from 'zod';

import { friendUserPageSchema } from '../domains/friend.model';

// 단방향 커서라 실행 중에는 모든 쪽을 두고, 기기에는 처음부터 다시 받을 수 있는 첫 쪽만 남긴다.
export function firstFriendPage(data: unknown) {
  if (!isMatching({ pages: P.array(), pageParams: P.array() }, data)) {
    return null;
  }
  const { pages, pageParams } = data;
  if (pages.length === 0 || pages.length !== pageParams.length) {
    return null;
  }
  return pages.length === 1 ? data : { pages: [pages[0]], pageParams: [pageParams[0]] };
}

// 여러 쪽을 남기던 저장본도 첫 쪽만 검증한다. 첫 커서 undefined는 JSON 배열에서 null이다.
export const friendUserPagesSchema = z.preprocess(
  firstFriendPage,
  z.object({
    pages: z.tuple([friendUserPageSchema]),
    pageParams: z.tuple([z.string().nullable()]),
  }),
);
