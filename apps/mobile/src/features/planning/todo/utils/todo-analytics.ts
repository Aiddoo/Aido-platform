import type { AppEventParams } from '@src/shared/analytics/schemas/analytics-event.schema';
import {
  TODO_EDITED_FIELD_ORDER,
  isTodoEditedFields,
} from '@src/shared/analytics/schemas/todo-analytics-payload.schema';

import { TodoSchedulePolicy } from '../domains/todo-schedule.model';
import type { TodoFieldChanges } from '../domains/todo.model';
import { toTodoPreferenceMetrics } from '../schemas/todo-analytics-payload.schema';
import type { TodoFormValues } from '../schemas/todo-form.schema';
import type { TodoComposition } from '../schemas/todo-request.schema';
import type { TodoSeriesEditOptions } from '../schemas/todo-series-request.schema';

export function toTodoEditedFields(
  fields: TodoFieldChanges,
  options: TodoSeriesEditOptions = {},
): AppEventParams<'todo_edited'>['field'] {
  const order = TODO_EDITED_FIELD_ORDER satisfies readonly (keyof TodoFieldChanges)[];
  const joined = order.filter((field) => field in fields).join(',');
  if (isTodoEditedFields(joined)) {
    return joined;
  }
  // oxlint-disable-next-line aido/no-strict-nullish -- repeat null은 반복 끝내기라 바꾼 것이다
  return options.repeat === undefined ? undefined : 'repeat';
}

/** 반복 규칙이 있으면 반복 만들기로 센다. 한 번짜리에는 반복 칸을 싣지 않는다 */
export function toTodoCreatedMetrics(
  values: TodoFormValues,
  composition: TodoComposition,
): AppEventParams<'todo_created'> {
  return {
    ...toTodoPreferenceMetrics(values),
    source: 'manual',
    creation_entry: values.repeat == null ? 'manual' : 'recurring',
    is_recurring: values.repeat != null,
    has_scheduled_time: TodoSchedulePolicy.findScheduledTime(values) != null,
    is_all_day: values.isAllDay,
    visibility: values.visibility,
    ...(values.repeat != null && {
      repeat_frequency: values.repeat.frequency,
      repeat_end: values.repeat.end.type,
    }),
    sub_todo_count: composition.subTodoCount,
    has_title_schedule: composition.hasTitleSchedule,
    is_copy: composition.isCopy,
  };
}
