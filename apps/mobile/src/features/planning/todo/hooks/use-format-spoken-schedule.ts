import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useSuspenseQuery } from '@tanstack/react-query';

import type { Todo } from '../domains/todo.model';
import { formatSpokenSchedule } from '../utils/todo-schedule-summary.view-model';

/** 할 일의 일정을 문장 속 말로 바꾸는 함수. 내 시간 표기를 따른다 */
export function useFormatSpokenSchedule(): (todo: Todo) => string {
  const { data: timeFormat } = useSuspenseQuery({
    ...useGetPreferenceQueryOptions(),
    select: selectTimeFormat,
  });
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  return (todo) => formatSpokenSchedule(todo, { todayKey, timeFormat, dateFormatContext });
}
