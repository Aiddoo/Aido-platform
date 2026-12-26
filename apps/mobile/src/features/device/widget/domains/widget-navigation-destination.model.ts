import { dateKeySchema } from '@src/shared/date/date-key';
import { z } from 'zod';

export const widgetFeedDateSchema = z.union([dateKeySchema, z.literal('today')]);
export const widgetFeedActionSchema = z.literal('add-todo');

/** 위젯이 여는 곳. URI 모양(외부 계약)은 `widgetNavigationUriSchema`가 읽는다 */
const widgetNavigationDestinationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('feed'),
    date: widgetFeedDateSchema,
    action: widgetFeedActionSchema.nullable(),
  }),
  z.object({ kind: z.literal('todo'), todoId: z.string() }),
]);
export type WidgetNavigationDestination = z.infer<typeof widgetNavigationDestinationSchema>;
