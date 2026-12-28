import { useTimeFormat } from '@src/features/identity/preference/hooks/use-time-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Text } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import {
  findTodoScheduleSummary,
  type TodoScheduleSummaryValue,
} from '../utils/todo-schedule-summary.view-model';

interface TodoScheduleSummaryProps extends Omit<ComponentProps<typeof Text>, 'children'> {
  value: TodoScheduleSummaryValue;
}

export function TodoScheduleSummary({ value, ...props }: TodoScheduleSummaryProps) {
  const timeFormat = useTimeFormat();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const summary = findTodoScheduleSummary(value, {
    todayKey,
    timeFormat,
    dateFormatContext,
  });

  if (summary == null) {
    return null;
  }

  return <Text {...props}>{summary}</Text>;
}
