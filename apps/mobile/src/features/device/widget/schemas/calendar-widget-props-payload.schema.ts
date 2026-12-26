import { z } from 'zod';

import { widgetSnapshotStatusSchema } from '../domains/widget-snapshot.model';
import { widgetTodoPropsSchema } from './widget-props-payload.schema';

const calendarWidgetDaySchema = z.object({
  date: z.string(),
  dayLabel: z.string(),
  /** outside 다른 달이라 비워 둠, complete 다 한 날, remaining 오늘부터 할 일이 남은 날, plain 나머지 */
  tone: z.enum(['outside', 'complete', 'remaining', 'plain']),
  isToday: z.boolean(),
  /** 같은 줄의 앞날·뒷날도 다 한 날이라 띠를 잇는다 */
  joinsPrevious: z.boolean(),
  joinsNext: z.boolean(),
});
export type CalendarWidgetDay = z.infer<typeof calendarWidgetDaySchema>;

const calendarWidgetPropsSchema = z.object({
  state: widgetSnapshotStatusSchema,
  monthLabel: z.string(),
  longMonthLabel: z.string(),
  weekdayLabels: z.array(z.string()),
  /** 첫 동기화 전에는 비어 있고 그때는 안내만 그린다 */
  weeks: z.array(z.array(calendarWidgetDaySchema)),
  /** 이번 달에 다 한 날. 없으면 실타래를 그리지 않는다 */
  completeDays: z.object({ count: z.string(), label: z.string() }).optional(),
  summary: z.string(),
  streakLabel: z.string().optional(),
  nextTodo: widgetTodoPropsSchema.optional(),
  stateTitle: z.string(),
  stateCta: z.string(),
  addTodoLabel: z.string().optional(),
  openAppUrl: z.string().optional(),
  addTodoUrl: z.string().optional(),
  catImageUri: z.string().optional(),
  localizeStateCopy: z.boolean().optional(),
});
export type CalendarWidgetProps = z.infer<typeof calendarWidgetPropsSchema>;
