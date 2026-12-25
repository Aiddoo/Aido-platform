import type {
  TodoRepeat as TodoRepeatDto,
  TodoRepeatEnd as TodoRepeatEndDto,
} from '@aido/api/contracts/todo/v1';
import { type DateKey, dateKeySchema } from '@src/shared/date/date-key';
import { match } from 'ts-pattern';

import {
  type TodoRepeat,
  type TodoRepeatEnd,
  TodoRepeatPolicy,
} from '../domains/todo-repeat.model';
import {
  createTodoRepeatFormValues,
  type TodoRepeatFormValues,
} from '../schemas/todo-repeat-form.schema';

function toRepeatEnd(end: TodoRepeatEndDto): TodoRepeatEnd {
  return match(end)
    .returnType<TodoRepeatEnd>()
    .with({ type: 'NEVER' }, () => ({ type: 'NEVER' }))
    .with({ type: 'UNTIL' }, ({ date }) => ({ type: 'UNTIL', date: dateKeySchema.parse(date) }))
    .with({ type: 'COUNT' }, ({ count }) => ({ type: 'COUNT', count }))
    .exhaustive();
}

export function toRepeat(dto: TodoRepeatDto): TodoRepeat {
  return match(dto)
    .returnType<TodoRepeat>()
    .with({ frequency: 'DAILY' }, ({ end }) => ({ frequency: 'DAILY', end: toRepeatEnd(end) }))
    .with({ frequency: 'WEEKLY' }, ({ interval, weekdays, end }) => ({
      frequency: 'WEEKLY',
      interval,
      weekdays: [...weekdays],
      end: toRepeatEnd(end),
    }))
    .with({ frequency: 'MONTHLY' }, ({ monthDay, end }) => ({
      frequency: 'MONTHLY',
      monthDay,
      end: toRepeatEnd(end),
    }))
    .exhaustive();
}

function toRepeatEndDto(end: TodoRepeatEnd): TodoRepeatEndDto {
  return match(end)
    .returnType<TodoRepeatEndDto>()
    .with({ type: 'NEVER' }, () => ({ type: 'NEVER' }))
    .with({ type: 'UNTIL' }, ({ date }) => ({ type: 'UNTIL', date }))
    .with({ type: 'COUNT' }, ({ count }) => ({ type: 'COUNT', count }))
    .exhaustive();
}

export function toRepeatDto(repeat: TodoRepeat): TodoRepeatDto {
  return match(repeat)
    .returnType<TodoRepeatDto>()
    .with({ frequency: 'DAILY' }, ({ end }) => ({ frequency: 'DAILY', end: toRepeatEndDto(end) }))
    .with({ frequency: 'WEEKLY' }, ({ interval, weekdays, end }) => ({
      frequency: 'WEEKLY',
      interval,
      weekdays: [...weekdays],
      end: toRepeatEndDto(end),
    }))
    .with({ frequency: 'MONTHLY' }, ({ monthDay, end }) => ({
      frequency: 'MONTHLY',
      monthDay,
      end: toRepeatEndDto(end),
    }))
    .exhaustive();
}

export function toTodoRepeatFormValues(
  startDate: DateKey,
  repeat: TodoRepeat | null,
): TodoRepeatFormValues {
  const base = createTodoRepeatFormValues(startDate);

  if (repeat == null) {
    return base;
  }

  const { end } = repeat;
  // 매주 7요일도 매일로 연다
  if (repeat.frequency === 'DAILY' || TodoRepeatPolicy.isEveryDay(repeat)) {
    return { ...base, frequency: 'DAILY', end };
  }

  return match(repeat)
    .returnType<TodoRepeatFormValues>()
    .with({ frequency: 'WEEKLY' }, ({ weekdays, interval }) => ({
      ...base,
      frequency: interval === 2 ? 'BIWEEKLY' : 'WEEKLY',
      weekdays: [...weekdays],
      end,
    }))
    .with({ frequency: 'MONTHLY' }, ({ monthDay }) => ({
      ...base,
      frequency: 'MONTHLY',
      monthDay,
      end,
    }))
    .exhaustive();
}
