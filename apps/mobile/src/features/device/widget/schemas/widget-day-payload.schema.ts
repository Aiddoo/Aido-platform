import { SUPPORTED_LOCALES, TIME_FORMATS } from '@aido/api/vocabulary';
import { z } from 'zod';

import { widgetSnapshotDaySchema, widgetTodoSchema } from '../domains/widget-snapshot-day.model';

/** 위젯은 번역하지 못해 쓰기 전에 앱 언어로 구워 둔다. `{count}`가 든 문구는 props를 만들 때 채운다 */
const widgetStringsSchema = z.object({
  addTodo: z.string(),
  remaining: z.string(),
  remainingShort: z.string(),
  streak: z.string(),
  allDone: z.object({ title: z.string(), cta: z.string(), short: z.string() }),
  empty: z.object({ title: z.string(), cta: z.string(), short: z.string() }),
  loggedOut: z.object({ title: z.string(), cta: z.string(), short: z.string() }),
  stale: z.object({ title: z.string(), cta: z.string(), short: z.string() }),
  calendar: z.object({ allDone: z.string(), empty: z.string(), completeDays: z.string() }),
  year: z.object({ count: z.string(), caption: z.string() }),
});
export type WidgetStrings = z.infer<typeof widgetStringsSchema>;

/** 모델의 하루에 위젯이 적을 제목과 문구를 더한 값 */
export const widgetDaySchema = widgetSnapshotDaySchema.extend({
  currentStreak: z.int().min(0),
  topTodos: z.array(
    widgetTodoSchema.extend({
      id: z.int(),
      title: z.string(),
      /** HEX. 앱 홈의 체크와 같은 색이다 */
      categoryColor: z.string(),
    }),
  ),
  locale: z.enum(SUPPORTED_LOCALES),
  timeFormat: z.enum(TIME_FORMATS),
  strings: widgetStringsSchema,
});
export type WidgetDay = z.infer<typeof widgetDaySchema>;

/** 오늘과, 받았으면 내일 */
export interface WidgetDaysSnapshot {
  days: [WidgetDay] | [WidgetDay, WidgetDay];
}
