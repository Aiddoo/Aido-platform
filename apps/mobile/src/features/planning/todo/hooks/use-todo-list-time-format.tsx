import {
  selectTimeFormat,
  useGetTimeFormatQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import type { TimeFormat } from '@src/shared/date/format/date-format';
import { useQuery } from '@tanstack/react-query';
import { createContext, type PropsWithChildren, use } from 'react';

const TodoListTimeFormatContext = createContext<TimeFormat>(selectTimeFormat(undefined));

// 표시 설정을 못 받아도 할 일은 보인다. 빈 목록에서도 같은 트리를 유지해 펼침·스크롤을 잃지 않는다.
export function TodoListTimeFormatProvider({
  hasRows,
  children,
}: PropsWithChildren<{ hasRows: boolean }>) {
  const { data: timeFormat = selectTimeFormat(undefined) } = useQuery({
    ...useGetTimeFormatQueryOptions(),
    enabled: hasRows,
    throwOnError: false,
  });

  return <TodoListTimeFormatContext value={timeFormat}>{children}</TodoListTimeFormatContext>;
}

export function useTodoListTimeFormat(): TimeFormat {
  return use(TodoListTimeFormatContext);
}
