import { t } from '@src/shared/i18n';
import { compact } from 'es-toolkit';

import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { TodoRepeat } from '../domains/todo-repeat.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { formatRepeatCadence } from './todo-repeat-summary.view-model';

const SPOKEN_SEPARATOR = ', ';

interface TodoRowLabelOptions {
  /** 종일이면 null */
  timeLabel: string | null;
  isReminderSilent: boolean;
  language: string;
}

/** 소리로 읽는 반복. 요일을 가운뎃점 대신 쉼표로 띄워 하나씩 읽게 한다 */
export function getSpokenRepeat(repeat: TodoRepeat | null, language: string): string {
  return repeat == null
    ? t('todo:chip.repeat')
    : t('todo:repeat.spokenRule', {
        rule: formatRepeatCadence(repeat, language, { weekdaySeparator: SPOKEN_SEPARATOR }),
      });
}

/** 시간·알림 꺼짐·반복을 읽는 순서대로 잇는다 */
export function getScheduleSpokenLabel({
  repeat,
  isRepeating,
  timeLabel,
  isReminderSilent,
  language,
}: TodoRowLabelOptions & { repeat: TodoRepeat | null; isRepeating: boolean }): string {
  return compact([
    timeLabel,
    timeLabel != null && isReminderSilent && t('todo:list.reminderOff'),
    isRepeating && getSpokenRepeat(repeat, language),
  ]).join(SPOKEN_SEPARATOR);
}

/** 할 일 한 줄을 스크린리더가 한 번에 읽는 이름. 모양으로만 보이는 것도 글로 넣는다 */
export function getTodoRowLabel(todo: Todo, options: TodoRowLabelOptions): string {
  const { total, completed } = SubTodoPolicy.getSubTodoStats(todo.subTodos);

  return compact([
    todo.title,
    todo.priority !== 'NONE' &&
      t('todo:priority.accessibility', { value: t(`todo:priority.${todo.priority}`) }),
    getScheduleSpokenLabel({
      ...options,
      repeat: todo.repeat,
      isRepeating: TodoPolicy.isRecurringTodo(todo),
    }),
    TodoPolicy.isPrivateTodo(todo) && t('todo:list.privateOnly'),
    SubTodoPolicy.hasSubTodos(todo.subTodos) &&
      t('todo:list.subTodoProgress', { total, completed }),
  ]).join(SPOKEN_SEPARATOR);
}
