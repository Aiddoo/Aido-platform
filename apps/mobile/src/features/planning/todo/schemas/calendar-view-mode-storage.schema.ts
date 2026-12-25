import { defineStoredValue } from '@src/shared/storage/define-stored-value';
import { z } from 'zod';

export const calendarViewModeSchema = z.enum(['week', 'month']);
export type CalendarViewMode = z.infer<typeof calendarViewModeSchema>;

/** 주·월은 기기에 남기고, 잠깐 훑어보는 한 해만 주소에 둔다 */
export const calendarViewSchema = z.enum([...calendarViewModeSchema.options, 'year']);
export type CalendarView = z.infer<typeof calendarViewSchema>;

/** 달력의 주·월 보기. 계정과 무관한 기기 설정이다 */
export const calendarViewModeStoredValue = defineStoredValue({
  key: 'aido_calendar_view_mode',
  schema: calendarViewModeSchema,
  fallback: 'week',
});
