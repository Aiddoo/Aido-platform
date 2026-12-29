import { PAGE_SIZE } from '@aido/api/vocabulary';
import { ok } from '@src/core/errors/result';
import { FORECAST_DAYS } from '@src/features/weather/constants/weather.constants';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  diffDateKeysInDays,
  getCalendarWeek,
  getIsoWeekDateRange,
  getMonthStartDateKey,
  type DateKey,
} from '@src/shared/date/date-key';
import { createHttpClientStub, createTestDi, createTestQueryClient } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreenHook } from '@src/testing/render';
import { useQueries, useQuery } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import { range } from 'es-toolkit';

import {
  createDailyCompletionsDto,
  createTodoDto,
  createTodoListResponseDto,
} from '../__tests__/todo.fixtures';
import type { DailyCompletionRange } from '../domains/daily-completions.model';
import {
  useGetDailyCompletionsInRangeQueriesOptions,
  useGetDailyCompletionsQueryOptions,
  useGetTodosByDateQueryOptions,
} from './todo.queries';

const COMPLETIONS_PATH = 'v1/daily-completions';

function listDates({ startDate, endDate }: DailyCompletionRange): DateKey[] {
  return range(diffDateKeysInDays(startDate, endDate) + 1).map((offset) =>
    addDaysToDateKey(startDate, offset),
  );
}

/** 그날의 할 일 수가 날짜(일)인 서버. 어느 범위로 물어도 같은 날은 같은 값이다 */
function createCompletionServer() {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async (_url, options) => {
    const requested = {
      startDate: createDateKey(String(options?.params?.startDate)),
      endDate: createDateKey(String(options?.params?.endDate)),
    };
    return ok(
      createDailyCompletionsDto({
        completions: listDates(requested).map((date) => ({
          date,
          totalTodos: Number(date.slice(-2)),
          completedTodos: 0,
          isComplete: false,
          completionRate: 0,
          categoryColors: ['#FF6B43'],
          categoryBreakdown: [
            {
              categoryId: 1,
              color: '#FF6B43',
              totalTodos: Number(date.slice(-2)),
              completedTodos: 0,
            },
          ],
        })),
        totalCompleteDays: 0,
        dateRange: requested,
      }),
    );
  });
  return httpClient;
}

/** 서버가 그 기간만 물었을 때 돌려준 값 — 기간 키로 따로 받던 때 화면이 보던 값이다 */
function expectedDays(dateRange: DailyCompletionRange) {
  return Object.fromEntries(
    listDates(dateRange).map((date) => [
      date,
      expect.objectContaining({ date, totalTodos: Number(date.slice(-2)) }),
    ]),
  );
}

describe('useGetDailyCompletionsInRangeQueriesOptions', () => {
  it.each(['2026-11-25', '2026-11-30', '2027-07-30'])(
    '오늘이 %s일 때 위젯·달력·이번 주 기록·날씨를 차례로 열어도 달 키 세 개(앞·이번·다음 달)로 한 번씩만 묻고 각자 보던 날만 본다',
    async (today) => {
      // Given
      const httpClient = createCompletionServer();
      // 앱 QueryClient처럼 받은 값을 5분 동안 새것으로 본다
      const queryClient = createTestQueryClient({
        defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
      });
      const di = createTestDi({ ports: { httpClient, queryClient } });
      const todayKey = createDateKey(today);
      const week = getCalendarWeek(todayKey);
      const widgetRange = { startDate: week.startDateKey, endDate: week.endDateKey };
      const weeklyRange = getIsoWeekDateRange(todayKey);
      const forecastRange = {
        startDate: todayKey,
        endDate: addDaysToDateKey(todayKey, FORECAST_DAYS - 1),
      };
      const renderRange = (dateRange: DailyCompletionRange) =>
        renderScreenHook(() => useQueries(useGetDailyCompletionsInRangeQueriesOptions(dateRange)), {
          di,
          withLocalDate: true,
        });

      // When
      const widget = await renderRange(widgetRange);
      const month = getMonthStartDateKey(todayKey);
      await renderScreenHook(
        () => ({
          shown: useQuery(useGetDailyCompletionsQueryOptions({ month })),
          previous: useQuery(
            useGetDailyCompletionsQueryOptions({ month: addMonthsToDateKey(month, -1) }),
          ),
          next: useQuery(
            useGetDailyCompletionsQueryOptions({ month: addMonthsToDateKey(month, 1) }),
          ),
        }),
        { di, withLocalDate: true },
      );
      await waitFor(() => expect(httpClient.get).toHaveBeenCalledTimes(3));
      const weekly = await renderRange(weeklyRange);
      const forecast = await renderRange(forecastRange);
      await waitFor(() => expect(forecast.result.current).toBeDefined());
      await waitFor(() => expect(weekly.result.current).toBeDefined());

      // Then
      expect(httpClient.get.mock.calls.map(([url]) => url)).toEqual(
        Array.from({ length: 3 }, () => COMPLETIONS_PATH),
      );
      expect(widget.result.current).toEqual(expectedDays(widgetRange));
      expect(weekly.result.current).toEqual(expectedDays(weeklyRange));
      expect(forecast.result.current).toEqual(expectedDays(forecastRange));
    },
  );
});

interface TodoPageStub {
  ids: number[];
  nextCursor: number | null;
}

/** 물을 때마다 다음 쪽을 주는 서버. 마지막 쪽 뒤로는 마지막 쪽을 되풀이한다 */
async function readDay(pages: readonly TodoPageStub[]) {
  const httpClient = createHttpClientStub();
  const requested: unknown[] = [];
  httpClient.get.mockImplementation(async (_url, options) => {
    const page = pages[Math.min(requested.length, pages.length - 1)];
    requested.push(options?.params?.cursor);
    return ok(
      createTodoListResponseDto({
        items: page?.ids.map((id) => createTodoDto({ id })) ?? [],
        pagination: {
          hasNext: page?.nextCursor != null,
          nextCursor: page?.nextCursor ?? null,
          size: PAGE_SIZE.MAX,
        },
      }),
    );
  });
  const { result } = await renderScreenHook(
    () => useQuery(useGetTodosByDateQueryOptions({ date: createDateKey('2026-03-08') })),
    { di: createTestDi({ ports: { httpClient } }), withLocalDate: true },
  );
  await waitFor(() => expect(result.current.data).toBeDefined());

  return { list: result.current.data, requested };
}

describe('useGetTodosByDateQueryOptions', () => {
  it('할 일이 200개를 넘는 날은 다음 쪽을 이어 받아 하루를 모두 보인다', async () => {
    // Given
    const firstPage = range(1, PAGE_SIZE.MAX + 1);
    const secondPage = range(PAGE_SIZE.MAX + 1, PAGE_SIZE.MAX + 6);

    // When
    const { list, requested } = await readDay([
      { ids: firstPage, nextCursor: 200 },
      { ids: secondPage, nextCursor: null },
    ]);

    // Then
    expect(list?.todos.map(({ id }) => id)).toEqual([...firstPage, ...secondPage]);
    expect(list).toMatchObject({ hasNext: false, nextCursor: null });
    expect(requested).toEqual([undefined, 200]);
  });

  it('쪽을 이어 받는 사이 순서가 바뀌어 두 쪽에 온 할 일은 한 번만 보인다', async () => {
    // When
    const { list } = await readDay([
      { ids: [1, 2], nextCursor: 2 },
      { ids: [2, 3], nextCursor: null },
    ]);

    // Then
    expect(list?.todos.map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  it('이어 받을 할 일이 그 사이 지워져 빈 쪽이 오면 덜 읽은 날로 남긴다', async () => {
    // When
    const { list } = await readDay([
      { ids: [1, 2], nextCursor: 2 },
      { ids: [], nextCursor: null },
    ]);

    // Then
    expect(list?.todos.map(({ id }) => id)).toEqual([1, 2]);
    expect(list).toMatchObject({ hasNext: true, nextCursor: null });
  });

  it('할 일이 없는 날은 다 읽은 날이다', async () => {
    // When
    const { list, requested } = await readDay([{ ids: [], nextCursor: null }]);

    // Then
    expect(list).toEqual({ todos: [], hasNext: false, nextCursor: null });
    expect(requested).toHaveLength(1);
  });

  it('커서가 끝나지 않아도 열 쪽까지만 묻고 덜 읽은 날로 남긴다', async () => {
    // When
    const { list, requested } = await readDay([{ ids: [1], nextCursor: 1 }]);

    // Then
    expect(requested).toHaveLength(10);
    expect(list).toMatchObject({ hasNext: true, nextCursor: 1 });
  });
});
