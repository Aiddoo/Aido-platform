import { userIdParamSchema } from '@aido/api/contracts/follow/v1';
import { todoCommentIdSchema } from '@aido/api/contracts/todo-comment/v1';
import { TODO_COMMENT_SORT } from '@aido/api/vocabulary';
import { type DateKey, dateKeySchema } from '@src/shared/date/date-key';
import { routeIdSchema } from '@src/shared/schemas/route-params.schema';
import { z } from 'zod';

import { calendarViewModeSchema } from './calendar-view-mode-storage.schema';

/** 주·월은 기기에 남기고, 잠깐 훑어보는 한 해만 주소에 둔다 */
const YEAR_VIEW = 'year';
export const calendarViewSchema = z.enum([...calendarViewModeSchema.options, YEAR_VIEW]);
export type CalendarView = z.infer<typeof calendarViewSchema>;

/** `/feed` 한 화면의 URL 값. `?date` 없으면 오늘, `?friendId` 없으면 내 피드, `?comment`는 알림·링크로 연 댓글 위치다 */
export const feedParamsSchema = z.object({
  date: z
    .union([dateKeySchema, z.literal('today')])
    .optional()
    .catch(undefined),
  /** 다른 화면·위젯이 피드에 보낸 할 일 추가 요청. `add-voice-todo`는 시트를 열자마자 듣기를 시작한다 */
  action: z.enum(['add-todo', 'add-voice-todo']).optional().catch(undefined),
  /** 내 달력의 한 해 보기 */
  view: z.literal(YEAR_VIEW).optional().catch(undefined),
  friendId: userIdParamSchema.shape.userId.optional().catch(undefined),
  todoId: routeIdSchema.optional().catch(undefined),
  sort: z.enum(TODO_COMMENT_SORT).catch(TODO_COMMENT_SORT.LATEST),
  comment: todoCommentIdSchema.optional().catch(undefined),
});

type FeedParams = z.output<typeof feedParamsSchema>;

/** 없거나 `today`면 오늘을 따라간다. 고른 날짜만 자정이 지나도 그대로 둔다 */
export function toFeedDateKey(date: FeedParams['date'], todayKey: DateKey): DateKey {
  return date == null || date === 'today' ? todayKey : date;
}

/** 고른 할 일에 딸린 URL 값. 할 일이나 친구가 바뀌면 이 값들을 함께 지운다 */
export const CLEARED_TODO_SELECTION = {
  todoId: undefined,
  comment: undefined,
  sort: undefined,
} satisfies Partial<FeedParams>;
