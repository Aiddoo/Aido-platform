import { ACTION_PLAN_LIMITS, TODO_ITEM_LIMITS, TODO_VISIBILITIES } from '@aido/api/vocabulary';
import { todoRepeatSchema } from '@src/features/planning/todo/domains/todo-repeat.model';
import { type DateKey, dateKeyFieldSchema } from '@src/shared/date/date-key';
import { z } from 'zod';

const { ACTION_TITLE_MAX_LENGTH: TITLE_MAX_LENGTH } = ACTION_PLAN_LIMITS;

const plannedActionIdSchema = z.string().min(1);

const plannedTodoShape = {
  type: z.literal('create-todo'),
  actionId: plannedActionIdSchema,
  title: z.string().trim().min(1).max(ACTION_PLAN_LIMITS.ACTION_TITLE_MAX_LENGTH),
  startDate: dateKeyFieldSchema,
  endDate: dateKeyFieldSchema.nullable(),
  scheduledTime: z.iso.time({ precision: -1 }).nullable(),
  repeat: todoRepeatSchema.nullable(),
  visibility: z.enum(TODO_VISIBILITIES).nullable(),
  items: z
    .array(
      z.object({ title: z.string().trim().min(1).max(ACTION_PLAN_LIMITS.ACTION_TITLE_MAX_LENGTH) }),
    )
    .max(TODO_ITEM_LIMITS.MAX_PER_TODO),
  categoryId: z.int().positive().nullable(),
  duplicateOfTodoId: z.int().positive().nullable(),
};

const plannedMemoShape = {
  type: z.literal('create-memo'),
  actionId: plannedActionIdSchema,
  title: z.string().trim().max(ACTION_PLAN_LIMITS.ACTION_TITLE_MAX_LENGTH),
  content: z.string().trim().min(1),
};

// 서버가 저장 때 막는 규칙(반복에는 종료일 없음, 종료일은 시작일 이후)을 카드를 고치는 동안에도 지킨다
export const plannedTodoSchema = z
  .object(plannedTodoShape)
  .refine((todo) => todo.repeat == null || todo.endDate == null, { path: ['endDate'] })
  .refine((todo) => todo.endDate == null || todo.startDate <= todo.endDate, { path: ['endDate'] });
export const plannedMemoSchema = z.object(plannedMemoShape);

export const plannedActionSchema = z.discriminatedUnion('type', [
  plannedTodoSchema,
  plannedMemoSchema,
]);
export type PlannedTodo = z.infer<typeof plannedTodoSchema>;
export type PlannedMemo = z.infer<typeof plannedMemoSchema>;
export type PlannedAction = z.infer<typeof plannedActionSchema>;

// 카테고리를 정하지 않은 할 일은 부르는 쪽이 정한 기본 카테고리에 넣는다. 고르는 폼도 같은 규칙이라 카테고리 값만 받는다
export function getPlannedCategoryId(
  categoryId: number | null,
  fallbackCategoryId: number,
): number {
  return categoryId ?? fallbackCategoryId;
}

/** 말 한마디에서 할 일이 하나뿐이라 자리를 나눌 이름이 없다. 늘 같아야 다시 보낸 요청이 같은 요청이다 */
const SPOKEN_ACTION_ID = 'spoken';

/** 휴대폰이 읽은 할 일 하나. 카테고리와 공개 범위는 저장할 때 기본값을 쓴다 */
export function createSpokenTodo(
  spoken: Pick<PlannedTodo, 'title' | 'startDate' | 'scheduledTime' | 'repeat'>,
): PlannedTodo {
  return {
    ...spoken,
    type: 'create-todo',
    actionId: SPOKEN_ACTION_ID,
    endDate: null,
    visibility: null,
    items: [],
    categoryId: null,
    duplicateOfTodoId: null,
  };
}

/** 메모가 없어졌다. 적어 둔 내용이 한 줄이면 그대로, 길면 메모 제목으로 할 일을 만든다. 서버가 새 앱에 주는 것과 같다 */
function toMemoTodo({ actionId, title, content }: PlannedMemo, startDate: DateKey) {
  const isOneLine = !content.includes('\n') && content.length <= TITLE_MAX_LENGTH;
  const [firstLine = content] = content.split('\n');
  const todoTitle = isOneLine || title === '' ? firstLine.slice(0, TITLE_MAX_LENGTH) : title;
  return {
    ...createSpokenTodo({ title: todoTitle, startDate, scheduledTime: null, repeat: null }),
    actionId,
  };
}

export const PlannedActionPolicy = {
  isTodoAction(action: PlannedAction): action is PlannedTodo {
    return action.type === 'create-todo';
  },

  isDuplicateAction(action: PlannedAction): boolean {
    return this.isTodoAction(action) && action.duplicateOfTodoId != null;
  },

  toTodo(action: PlannedAction, startDate: DateKey): PlannedTodo {
    return this.isTodoAction(action) ? action : toMemoTodo(action, startDate);
  },

  withoutRepeat(action: PlannedAction): PlannedAction {
    return this.isTodoAction(action) ? { ...action, repeat: null } : action;
  },

  /** 고른 카테고리가 그 사이 지워졌다 */
  isCategoryMissing(action: PlannedAction, categoryIds: readonly number[]): boolean {
    return (
      this.isTodoAction(action) &&
      action.categoryId != null &&
      !categoryIds.includes(action.categoryId)
    );
  },
};
