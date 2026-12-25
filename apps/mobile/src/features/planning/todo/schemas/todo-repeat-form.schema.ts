import { DAYS_OF_WEEK, TODO_REPEAT_MONTH_DAY_MAX } from '@aido/api/vocabulary';
import { type DateKey, dateKeyFieldSchema, getDayOfMonth } from '@src/shared/date/date-key';
import { getDateKeyDayOfWeek, sortDaysOfWeek } from '@src/shared/date/day-of-week';
import { match } from 'ts-pattern';
import { z } from 'zod';

import {
  type TodoRepeat,
  todoRepeatEndSchema,
  TodoRepeatPolicy,
} from '../domains/todo-repeat.model';

/** 직접 고르기의 네 갈래. 2주마다는 규칙에서 매주의 간격이지만 고를 때는 따로 고른다 */
export const TODO_REPEAT_FORM_FREQUENCIES = ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'] as const;

const todoRepeatFormShape = z.object({
  /** 회차를 세기 시작하는 날. 고르기에서 바꾸지 않는다 */
  startDate: dateKeyFieldSchema,
  frequency: z.enum(TODO_REPEAT_FORM_FREQUENCIES),
  /** 매일이나 매월로 바꿔도 남아 있어 매주로 돌아오면 고른 요일이 그대로다 */
  weekdays: z.array(z.enum(DAYS_OF_WEEK)),
  monthDay: z.int().min(1).max(TODO_REPEAT_MONTH_DAY_MAX),
  end: todoRepeatEndSchema,
});

export type TodoRepeatFormValues = z.input<typeof todoRepeatFormShape>;

/** 처음 고를 때의 값. 시작일의 요일과 날짜를 따르고 끝없이 반복한다 */
export function createTodoRepeatFormValues(startDate: DateKey): TodoRepeatFormValues {
  return {
    startDate,
    frequency: 'WEEKLY',
    weekdays: [getDateKeyDayOfWeek(startDate)],
    monthDay: getDayOfMonth(startDate),
    end: { type: 'NEVER' },
  };
}

function toWeeklyRepeat(
  { weekdays, end }: TodoRepeatFormValues,
  interval: 1 | 2,
): TodoRepeat | null {
  if (weekdays.length === 0) {
    return null;
  }
  const weekly: TodoRepeat = {
    frequency: 'WEEKLY',
    interval,
    weekdays: sortDaysOfWeek(weekdays),
    end,
  };
  return TodoRepeatPolicy.isEveryDay(weekly) ? { frequency: 'DAILY', end } : weekly;
}

// 폼 검사(.check)가 규칙으로 바뀌는지로 판정해 스키마 옆에 둔다. mapper로 옮기면 스키마가 apis를 본다
export function toTodoRepeat(values: TodoRepeatFormValues): TodoRepeat | null {
  return match(values.frequency)
    .returnType<TodoRepeat | null>()
    .with('DAILY', () => ({ frequency: 'DAILY', end: values.end }))
    .with('WEEKLY', () => toWeeklyRepeat(values, 1))
    .with('BIWEEKLY', () => toWeeklyRepeat(values, 2))
    .with('MONTHLY', () => ({
      frequency: 'MONTHLY',
      monthDay: values.monthDay,
      end: values.end,
    }))
    .exhaustive();
}

export type TodoRepeatFormIssue = 'no-weekdays' | 'no-occurrence';

export function findTodoRepeatFormIssue(values: TodoRepeatFormValues): TodoRepeatFormIssue | null {
  const repeat = toTodoRepeat(values);
  if (repeat == null) {
    return 'no-weekdays';
  }
  return TodoRepeatPolicy.findFirstRepeatOccurrenceDateKey(repeat, values.startDate) == null
    ? 'no-occurrence'
    : null;
}

const ISSUE_PATH = {
  'no-weekdays': 'weekdays',
  'no-occurrence': 'end',
} as const satisfies Record<TodoRepeatFormIssue, keyof TodoRepeatFormValues>;

export const todoRepeatFormSchema = todoRepeatFormShape.check(({ value, issues }) => {
  const issue = findTodoRepeatFormIssue(value);
  if (issue != null) {
    issues.push({ code: 'custom', input: value, message: issue, path: [ISSUE_PATH[issue]] });
  }
});
