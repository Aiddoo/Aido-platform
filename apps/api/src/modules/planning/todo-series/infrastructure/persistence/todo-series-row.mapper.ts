import { match } from "ts-pattern";
import { z } from "zod";

import type { todoSeries } from "#api/platform/database/schema/index";

import { restoreRepeatRule } from "../../domain/repeat-rule-restoration.domain-service.js";
import { TodoSeries } from "../../domain/todo-series.aggregate.js";

type TodoSeriesRow = typeof todoSeries.$inferSelect;

// 규칙을 저장할 때 함께 다시 쓰므로 예전 항목과 추가 필드를 보존한다.
const checklistTemplateSchema = z.array(z.looseObject({ title: z.string() }));

export function toTodoSeries(row: TodoSeriesRow): TodoSeries {
  return TodoSeries.reconstitute({
    id: row.id,
    originSeriesId: row.originSeriesId,
    userId: row.userId,
    categoryId: row.categoryId,
    title: row.title,
    priority: row.priority,
    reminderMinutes: row.reminderMinutes,
    visibility: row.visibility,
    scheduledLocalTime: row.scheduledLocalTime,
    timezone: row.timezone,
    rule: restoreRepeatRule(row).toPrimitives(),
    startDate: row.startDate,
    checklistTemplate: checklistTemplateSchema.parse(row.checklistTemplate),
    nextOccurrenceDate: row.nextOccurrenceDate,
    generatedCount: row.generatedCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

// 규칙의 updatedAt은 도메인이 바꾸지 않아 저장소가 쓸 때마다 ClockPort 값으로 채운다
export function toTodoSeriesRow(
  series: TodoSeries,
): Omit<typeof todoSeries.$inferInsert, "updatedAt"> {
  const primitives = series.toPrimitives();
  const { frequency, interval, weekdays, monthDay, end } = primitives.rule;
  const { repeatUntil, repeatCount } = match(end)
    .with({ type: "NEVER" }, () => ({ repeatUntil: null, repeatCount: null }))
    .with({ type: "UNTIL" }, ({ date }) => ({
      repeatUntil: Temporal.PlainDate.from(date),
      repeatCount: null,
    }))
    .with({ type: "COUNT" }, ({ count }) => ({ repeatUntil: null, repeatCount: count }))
    .exhaustive();
  return {
    id: primitives.id,
    originSeriesId: primitives.originSeriesId,
    userId: primitives.userId,
    categoryId: primitives.categoryId,
    title: primitives.title,
    priority: primitives.priority,
    reminderMinutes: primitives.reminderMinutes,
    visibility: primitives.visibility,
    scheduledLocalTime: primitives.scheduledLocalTime,
    timezone: primitives.timezone,
    repeatFrequency: frequency,
    repeatInterval: interval,
    repeatWeekdays: weekdays == null ? null : [...weekdays],
    repeatMonthDay: monthDay,
    startDate: primitives.startDate,
    repeatUntil,
    repeatCount,
    checklistTemplate: [...primitives.checklistTemplate],
    nextOccurrenceDate: primitives.nextOccurrenceDate,
    generatedCount: primitives.generatedCount,
    createdAt: primitives.createdAt,
  };
}
