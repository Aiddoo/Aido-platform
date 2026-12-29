import {
  TODO_EDIT_SCOPES,
  TODO_IMPORT_TIME_MODES,
  TODO_PRIORITIES,
  TODO_REPEAT_FREQUENCIES,
  TODO_VISIBILITIES,
} from '@aido/api/vocabulary';
import { CATEGORY_COLORS } from '@src/shared/constants/category-colors';
import { z } from 'zod';

import { analyticsSourceSchema } from '../event-vocabulary';

// GA의 field는 폼 순서로 고친 칸 이름만 쉼표로 잇는다. 반복만 바꾼 경우는 repeat 하나다.
export const TODO_EDITED_FIELD_ORDER = [
  'title',
  'categoryId',
  'startDate',
  'endDate',
  'scheduledTime',
  'isAllDay',
  'visibility',
  'priority',
  'reminderMinutes',
] as const;

type JoinedInOrder<Fields extends readonly string[]> = Fields extends readonly [
  infer Head extends string,
  ...infer Tail extends readonly string[],
]
  ? Head | `${Head},${JoinedInOrder<Tail>}` | JoinedInOrder<Tail>
  : never;

type TodoEditedFields = JoinedInOrder<typeof TODO_EDITED_FIELD_ORDER> | 'repeat';

export function isTodoEditedFields(value: unknown): value is TodoEditedFields {
  if (typeof value !== 'string') {
    return false;
  }
  if (value === 'repeat') {
    return true;
  }
  const orderedFields: readonly string[] = TODO_EDITED_FIELD_ORDER;
  const positions = value.split(',').map((name) => orderedFields.indexOf(name));
  return positions.every((position, index) => position > (positions[index - 1] ?? -1));
}

const todoPreferenceMetrics = {
  priority: z.enum(TODO_PRIORITIES).exactOptional(),
  reminder_mode: z.enum(['all_day', 'default', 'off', 'custom']).exactOptional(),
  reminder_count: z.int().nonnegative().exactOptional(),
};

export const todoCreatedSchema = z.strictObject({
  ...todoPreferenceMetrics,
  source: analyticsSourceSchema.extract(['manual']),
  creation_entry: z.enum(['manual', 'recurring']),
  is_recurring: z.boolean(),
  has_scheduled_time: z.boolean(),
  is_all_day: z.boolean(),
  visibility: z.enum(TODO_VISIBILITIES),
  repeat_frequency: z.enum(TODO_REPEAT_FREQUENCIES).exactOptional(),
  repeat_end: z.enum(['NEVER', 'UNTIL', 'COUNT']).exactOptional(),
  sub_todo_count: z.int().nonnegative().exactOptional(),
  has_title_schedule: z.boolean().exactOptional(),
  is_copy: z.boolean().exactOptional(),
});

export const todoEditedSchema = z.strictObject({
  todo_id: z.int(),
  field: z.custom<TodoEditedFields>(isTodoEditedFields).exactOptional(),
  ...todoPreferenceMetrics,
});

export const todoSeriesSchema = z.strictObject({ scope: z.enum(TODO_EDIT_SCOPES) });
export const todoIdSchema = z.strictObject({ todo_id: z.int() });
export const todoItemSchema = todoIdSchema.extend({ item_id: z.int() });
export const todoCountSchema = z.strictObject({ todo_count: z.int().nonnegative() });

export const categoryCreatedSchema = z.strictObject({
  color: z.enum([...CATEGORY_COLORS, 'other']),
});
export const categoryTodoCountSchema = z.strictObject({
  todo_count_bucket: z.enum(['0', '1_9', '10_49', '50_plus']),
});

const todoImportCountBucketSchema = z.enum([
  '0',
  '1_10',
  '11_50',
  '51_200',
  '201_1000',
  '1001_plus',
]);
export const todoImportStepSchema = z.strictObject({
  step: z.enum(['permission', 'calendars', 'categories', 'options']),
});
export const todoImportFailedSchema = z.strictObject({
  reason: z.enum(['server_failed', 'canceled', 'abandoned']),
});
export const todoImportResumeSchema = z.strictObject({
  trigger: z.enum(['mount', 'foreground', 'online']),
});
export const todoImportCreatedSchema = z.strictObject({
  range_days: z.int().nonnegative(),
  calendar_count: z.int().nonnegative(),
  item_bucket: todoImportCountBucketSchema,
  time_mode: z.enum(TODO_IMPORT_TIME_MODES),
  visibility: z.enum(TODO_VISIBILITIES),
  new_category_count: z.int().nonnegative(),
});
export const todoImportCompletedSchema = z.strictObject({
  created_bucket: todoImportCountBucketSchema,
  skipped_duplicate: z.int().nonnegative(),
  skipped_capacity: z.int().nonnegative(),
});

export type TodoImportStep = z.input<typeof todoImportStepSchema>['step'];
export type TodoImportCountBucket = z.input<typeof todoImportCountBucketSchema>;
export type TodoImportFailureReason = z.input<typeof todoImportFailedSchema>['reason'];
export type TodoImportResumeTrigger = z.input<typeof todoImportResumeSchema>['trigger'];
