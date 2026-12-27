import { createSubTodoTitles } from '@src/features/planning/todo/domains/sub-todo.model';
import {
  type TitleSchedule,
  TitleSchedulePolicy,
} from '@src/features/planning/todo/domains/title-schedule.model';
import {
  type TodoSchedule,
  TodoSchedulePolicy,
} from '@src/features/planning/todo/domains/todo-schedule.model';
import type { TodoComposerFormValues } from '@src/features/planning/todo/schemas/todo-form.schema';
import type { TodoComposition } from '@src/features/planning/todo/schemas/todo-request.schema';
import type { DateKey } from '@src/shared/date/date-key';
import { isEqual, pick } from 'es-toolkit';

import type { TodoCopy } from '../domains/todo-copy.model';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';

const SCHEDULE_FIELDS = ['startDate', 'endDate', 'scheduledTime', 'isAllDay', 'repeat'] as const;

/** "하나 더 만들기"로 연 폼의 처음 값. 제목에 남은 날짜 글은 가져온 날짜·시각을 덮지 않게 읽지 않는다 */
export function toTodoCreateFormValues(
  copy: TodoCopy,
  ignoredTitleTexts: readonly string[],
): TodoCreateFormValues {
  return { ...copy, repeat: null, titleSchedule: null, ignoredTitleTexts: [...ignoredTitleTexts] };
}

interface ResumedTodoCreateFields {
  startDate: DateKey;
  categoryId: number;
  /** 제목에 쓴 날짜를 지금 기준으로 다시 읽은 값. 저장한 값을 쓰면 글자를 칠 때 바뀐다 */
  titleSchedule: TitleSchedule | null;
}

/** 이어 쓰는 초안의 처음 값. 시작일을 옮기면 기간과 반복이 따라간다 */
export function toResumedTodoCreateFormValues(
  draft: TodoCreateFormValues,
  { startDate, categoryId, titleSchedule }: ResumedTodoCreateFields,
): TodoCreateFormValues {
  return {
    ...draft,
    ...TodoSchedulePolicy.withStartDate(pick(draft, SCHEDULE_FIELDS), startDate, {
      isSeriesOccurrence: false,
    }),
    categoryId,
    titleSchedule,
  };
}

/** 칩과 요청이 쓰는 값. 제목에서 읽은 일정을 칸에 반영하고 읽은 글을 제목에서 뺀다 */
export function toWrittenTodoFormValues({
  subTodoTitles: _subTodoTitles,
  titleSchedule,
  ignoredTitleTexts: _ignoredTitleTexts,
  ...chosen
}: TodoCreateFormValues): TodoComposerFormValues {
  if (titleSchedule == null) {
    return chosen;
  }
  return {
    ...chosen,
    ...TitleSchedulePolicy.getTodoSchedule(titleSchedule, chosen),
    title: titleSchedule.title,
  };
}

/** 칩으로 고르는 칸 */
export type ChosenTodoFields = TodoSchedule &
  Pick<TodoComposerFormValues, 'visibility' | 'categoryId' | 'priority' | 'reminderMinutes'>;

const CHOSEN_FIELDS = [
  ...SCHEDULE_FIELDS,
  'visibility',
  'categoryId',
  'priority',
  'reminderMinutes',
] as const;

/**
 * 칩으로 고른 값을 담은 폼 값. 글로 쓴 일정을 칩으로 바꾸면 고른 값이 이기고 그 글은 더는 읽지 않는다.
 * 글에 없는 칸("내일 회의"의 시각·반복)을 고르면 글은 그대로 읽어 제목에서 뺀다. 일정이 아닌 칩(카테고리·공개·우선순위)만 바꾸면 읽은 일정이 칸에 굳지 않게 일정 칸은 그대로 둔다
 */
export function toChosenTodoCreateFormValues(
  values: TodoCreateFormValues,
  chosen: ChosenTodoFields,
): TodoCreateFormValues {
  const chosenFields = pick(chosen, CHOSEN_FIELDS);
  const { titleSchedule } = values;
  if (titleSchedule == null) {
    return { ...values, ...chosenFields };
  }
  const written = toWrittenTodoFormValues(values);
  if (isEqual(pick(chosenFields, SCHEDULE_FIELDS), pick(written, SCHEDULE_FIELDS))) {
    return { ...values, ...chosenFields, ...pick(values, SCHEDULE_FIELDS) };
  }
  if (TitleSchedulePolicy.isKeptIn(titleSchedule, pick(chosenFields, SCHEDULE_FIELDS))) {
    return { ...values, ...chosenFields };
  }
  return {
    ...values,
    ...chosenFields,
    titleSchedule: null,
    ignoredTitleTexts: [
      ...values.ignoredTitleTexts,
      ...TitleSchedulePolicy.getWrittenTexts(titleSchedule),
    ],
  };
}

interface TodoCreation {
  values: TodoComposerFormValues;
  subTodoTitles: string[];
  composition: TodoComposition;
}

/** 만들기 요청과 분석에 실을 값 */
export function toTodoCreation(
  values: TodoCreateFormValues,
  { isCopy }: Pick<TodoComposition, 'isCopy'>,
): TodoCreation {
  const subTodoTitles = createSubTodoTitles(values.subTodoTitles);

  return {
    values: toWrittenTodoFormValues(values),
    subTodoTitles,
    composition: {
      subTodoCount: subTodoTitles.length,
      hasTitleSchedule: values.titleSchedule != null,
      isCopy,
    },
  };
}
