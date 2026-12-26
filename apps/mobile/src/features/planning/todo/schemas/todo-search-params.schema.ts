import { TODO_SEARCH_SORTS } from '@aido/api/vocabulary';
import { z } from 'zod';

/** 할 일 검색의 순서(`?sort=`). 없거나 모르는 값이면 최근에 만든 순이다 */
export const todoSearchParamsSchema = z.object({
  sort: z.enum(TODO_SEARCH_SORTS).catch('LATEST'),
});
