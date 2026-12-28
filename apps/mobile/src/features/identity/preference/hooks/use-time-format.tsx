import type { TimeFormat } from '@src/shared/date/format/date-format';
import { useQuery } from '@tanstack/react-query';
import { createContext, type PropsWithChildren, use } from 'react';

import { selectTimeFormat, useGetTimeFormatQueryOptions } from '../queries/preference.queries';

const TimeFormatContext = createContext<TimeFormat>(selectTimeFormat(undefined));

// 설정이 늦어도 내용을 먼저 그린다. 구독을 끌 때도 같은 트리를 유지해 펼침·스크롤을 잃지 않는다.
export function TimeFormatProvider({
  isEnabled = true,
  children,
}: PropsWithChildren<{ isEnabled?: boolean }>) {
  const { data: timeFormat = selectTimeFormat(undefined) } = useQuery({
    ...useGetTimeFormatQueryOptions(),
    enabled: isEnabled,
    throwOnError: false,
  });

  return <TimeFormatContext value={timeFormat}>{children}</TimeFormatContext>;
}

export function useTimeFormat(): TimeFormat {
  return use(TimeFormatContext);
}
