import { type DateKey, getYearStartDateKey } from '@src/shared/date/date-key';
import { useAndroidBackHandler } from '@src/shared/hooks/use-android-back-handler';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Box } from '@src/shared/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { match, P } from 'ts-pattern';

import { isBeyondRepeatHorizon, isMonthBeyondRepeatHorizon } from '../../domains/todo-series.model';
import { useCalendarView } from '../../hooks/use-calendar-view';
import { useFeedDateKey } from '../../hooks/use-feed-params';
import { prefetchTodosByDate } from '../../queries/todo-cache';
import {
  useGetDailyCompletionsQueryOptions,
  useGetTodosByDateQueryOptionsFactory,
  useGetYearlyCompletionsQueryOptions,
} from '../../queries/todo.queries';
import {
  getCalendarPageMonth,
  getCalendarPageRange,
  getSelectedPageMonth,
} from '../../utils/calendar-grid.view-model';
import { Calendar } from './calendar';
import { CalendarGrid, type CalendarGridPage } from './calendar-grid';
import { type CalendarYearPage, CalendarYearPager } from './calendar-year-pager';

interface MyCalendarProps {
  /** 반복을 미리 만드는 기간을 넘긴 날에 달력 아래에 두는 안내. 스스로 열 차례는 화면이 정해 안내에 넘긴다 */
  repeatHorizonHint: ReactNode;
  /** 년 보기를 알리는 처음 안내. 기간 안내가 보이는 동안에는 두지 않는다 */
  yearHint: ReactNode;
}

export function MyCalendar({ repeatHorizonHint, yearHint }: MyCalendarProps) {
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const [view, { setView, closeYear }] = useCalendarView();
  const todayKey = useTodayKey();
  const { isError, refetch } = useShownCompletionsQuery();
  // 월 보기는 그 달이 일부라도 넘어가면(표시가 끊겨 보인다), 주와 한 해 보기는 고른 날이 넘어가면 안내한다
  const isHorizonHintVisible = match(view)
    .with('month', () => isMonthBeyondRepeatHorizon({ dateKey: selectedDateKey, todayKey }))
    .with(P.union('week', 'year'), () =>
      isBeyondRepeatHorizon({ dateKey: selectedDateKey, todayKey }),
    )
    .exhaustive();

  const status = match({ isError, isHorizonHintVisible })
    .with({ isError: true }, () => <Calendar.Error onRetry={() => refetch()} />)
    .with({ isHorizonHintVisible: true }, () => (
      <Box className="items-start">{repeatHorizonHint}</Box>
    ))
    .otherwise(() => undefined);

  // 피드는 탭의 첫 화면이라 따로 받지 않으면 한 해 보기에서 뒤로 갈 때 앱을 떠난다
  useAndroidBackHandler({
    isEnabled: view === 'year',
    onBack: () => {
      closeYear();
      return true;
    },
  });

  return (
    <Calendar
      value={selectedDateKey}
      onChange={setSelectedDateKey}
      view={view}
      onViewChange={setView}
      views={['week', 'month', 'year']}
      viewTabsHint={isHorizonHintVisible ? undefined : yearHint}
      status={status}
    >
      {(page) =>
        match(page)
          .with({ viewMode: P.union('week', 'month') }, (gridPage) => (
            <MyCalendar.Page {...gridPage} />
          ))
          .with({ viewMode: 'year' }, (yearPage) => <MyCalendar.Year {...yearPage} />)
          .exhaustive()
      }
    </Calendar>
  );
}

/** 보고 있는 달이나 해를 받았는지. 쪽이 읽는 것과 같은 키라 요청이 늘지 않는다 */
function useShownCompletionsQuery() {
  const [view] = useCalendarView();
  const [selectedDateKey] = useFeedDateKey();
  const isYearShown = view === 'year';
  const month = getSelectedPageMonth(isYearShown ? 'month' : view, selectedDateKey);
  const monthly = useQuery({
    ...useGetDailyCompletionsQueryOptions({ month }),
    enabled: !isYearShown,
  });
  const yearly = useQuery({
    ...useGetYearlyCompletionsQueryOptions({ year: getYearStartDateKey(selectedDateKey) }),
    enabled: isYearShown,
  });

  return isYearShown ? yearly : monthly;
}

/** 쪽마다 자기 날만 읽어, 하루를 체크하면 그날이 있는 쪽만 다시 그린다. 옆 쪽이 미리 붙으며 자기 달을 받아 두어 넘긴 쪽의 표시가 비지 않는다 */
function MyCalendarPage(page: CalendarGridPage) {
  const { viewMode, pageKey, value } = page;
  const month = getCalendarPageMonth(viewMode, pageKey);
  const selectedMonth = getSelectedPageMonth(viewMode, value);
  const queryClient = useQueryClient();
  const getTodosByDateQueryOptions = useGetTodosByDateQueryOptionsFactory();
  const { isSuccess: isSelectedMonthLoaded } = useQuery(
    useGetDailyCompletionsQueryOptions({ month: selectedMonth }),
  );
  const { data: completions } = useQuery({
    ...useGetDailyCompletionsQueryOptions({
      month,
      range: getCalendarPageRange(viewMode, pageKey),
    }),
    // 옆 쪽의 달은 보고 있는 달을 받은 뒤에 묻는다. 앱을 켤 때 할 일 목록과 다투지 않는다
    enabled: month === selectedMonth || isSelectedMonthLoaded,
  });

  const prefetchTodos = (dateKey: DateKey) => {
    prefetchTodosByDate(queryClient, getTodosByDateQueryOptions(dateKey));
  };

  return <CalendarGrid {...page} completions={completions} onPrefetch={prefetchTodos} />;
}
MyCalendar.Page = MyCalendarPage;

function MyCalendarYear(page: CalendarYearPage) {
  const { data: completions } = useQuery(
    useGetYearlyCompletionsQueryOptions({ year: getYearStartDateKey(page.value) }),
  );

  return <CalendarYearPager {...page} completions={completions} />;
}
MyCalendar.Year = MyCalendarYear;
