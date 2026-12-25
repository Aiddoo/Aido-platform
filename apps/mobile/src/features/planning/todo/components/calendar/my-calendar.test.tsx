import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { writeStoredValue } from '@src/shared/storage/define-stored-value';
import { givenAndroidBack } from '@src/testing/android-back';
import {
  createHttpClientStub,
  createMemoryObservableSyncStorage,
  createRouteParamsFake,
  createTestDi,
  createTestQueryClient,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { countLiveMockPictures } from '@src/testing/mocks/react-native-skia';
import { createDeviceTraitsStub } from '@src/testing/ports/device-traits.stub';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { uniq } from 'es-toolkit';
import { router } from 'expo-router';
import { Skia } from 'react-native-skia';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../../__tests__/daily-completion.fixtures';
import { createParentTodo } from '../../__tests__/sub-todo.fixtures';
import { createDailyCompletionsDto, createTodoApiError } from '../../__tests__/todo.fixtures';
import type { DailyCompletionSummary } from '../../domains/daily-completion.model';
import { syncDailyCompletionWithList } from '../../queries/todo-cache';
import { TODO_QUERY_KEYS } from '../../queries/todo-query-keys';
import {
  type CalendarViewMode,
  calendarViewModeStoredValue,
} from '../../schemas/calendar-view-mode-storage.schema';
import { CalendarDateCell } from './calendar-date-cell';
import { CALENDAR_CENTER_PAGE, CALENDAR_TOTAL_PAGES } from './calendar-pager';
import { MyCalendar } from './my-calendar';

const TODAY = createDateKey('2026-12-25');
const TODAY_LABEL = '2026년 12월 25일';
const COMPLETIONS_PATH = 'v1/daily-completions';
const PAGE_WIDTH_PT = 390;
const PAGE_HEIGHT_PT = 354;
const LOAD_ERROR = '캘린더 표시를 불러오지 못했어요';

/** 오늘은 셋 중 하나, 어제는 둘 다, 지난달 30일은 하나를 끝냈다 */
const COMPLETIONS = [
  createDailyCompletion({
    date: '2026-11-30',
    categoryBreakdown: [createCategoryCompletion({ completedTodos: 1 })],
  }),
  createDailyCompletion({
    date: '2026-12-24',
    categoryBreakdown: [createCategoryCompletion({ totalTodos: 2, completedTodos: 2 })],
  }),
  createDailyCompletion({
    date: TODAY,
    categoryBreakdown: [createCategoryCompletion({ totalTodos: 3, completedTodos: 1 })],
  }),
];

/** 물은 기간의 날만 돌려주는 서버 */
function createCompletionServer(completions: readonly DailyCompletionSummary[] = COMPLETIONS) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async (_url, options) => {
    const startDate = String(options?.params?.startDate);
    const endDate = String(options?.params?.endDate);
    return ok(
      createDailyCompletionsDto({
        completions: completions
          .filter(({ date }) => startDate <= date && date <= endDate)
          .map((completion) => ({ ...completion, categoryColors: [] })),
        dateRange: { startDate, endDate },
      }),
    );
  });
  return httpClient;
}

interface RenderMyCalendarOptions {
  viewMode?: CalendarViewMode;
  params?: Record<string, string>;
  httpClient?: ReturnType<typeof createHttpClientStub>;
  isLowMemoryDevice?: boolean;
}

async function renderMyCalendar({
  viewMode = 'month',
  params = {},
  httpClient = createCompletionServer(),
  isLowMemoryDevice = false,
}: RenderMyCalendarOptions = {}) {
  createRouteParamsFake(params);
  const syncStorage = createMemoryObservableSyncStorage();
  writeStoredValue(syncStorage, calendarViewModeStoredValue, viewMode);
  // 앱 QueryClient처럼 받은 값을 5분 동안 새것으로 본다
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
  });
  const view = await renderScreen(<MyCalendar repeatHorizonHint={null} yearHint={null} />, {
    di: createTestDi({
      ports: {
        httpClient,
        queryClient,
        syncStorage,
        deviceTraits: createDeviceTraitsStub({ isLowMemoryDevice }),
      },
    }),
    withLocalDate: true,
  });
  await settle();
  await attachNeighborPages();

  return { ...view, httpClient, queryClient };
}

/** 테스트에는 레이아웃이 없어 목록이 보이는 쪽 하나만 그린다. 기기처럼 폭과 스크롤 자리를 알려 양옆 쪽까지 붙인다 */
async function attachNeighborPages() {
  const pagerBox = screen.queryByTestId('calendar-pager')?.parent;
  if (pagerBox == null) {
    return;
  }
  const size = { width: PAGE_WIDTH_PT, height: PAGE_HEIGHT_PT };
  const contentSize = { width: PAGE_WIDTH_PT * CALENDAR_TOTAL_PAGES, height: PAGE_HEIGHT_PT };
  await fireEvent.layout(pagerBox, size);
  const pager = screen.getByTestId('calendar-pager');
  await fireEvent(pager, 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...size } } });
  await fireEvent(pager, 'contentSizeChange', contentSize.width, contentSize.height);
  await fireEvent.scroll(pager, {
    timeStamp: 1,
    nativeEvent: {
      contentOffset: { x: PAGE_WIDTH_PT * CALENDAR_CENTER_PAGE, y: 0 },
      contentSize,
      layoutMeasurement: size,
    },
  });
  await settle();
}

/** 옆 쪽을 붙이는 목록의 다음 배치와 조회 알림까지 흘린다. 둘 다 타이머라 시간만 보내면 된다 */
async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
}

function getRequestedStartDates(httpClient: ReturnType<typeof createHttpClientStub>) {
  return httpClient.get.mock.calls
    .filter(([url]) => url === COMPLETIONS_PATH)
    .map(([, options]) => options?.params?.startDate);
}

const getDay = (name: string) => screen.getByRole('button', { name });

describe('MyCalendar', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 11, 25, 9) });

  describe('완료 기록', () => {
    it('처음 열면 보고 있는 달을 먼저 묻고, 받은 뒤 앞뒤 달을 한 번씩만 묻는다', async () => {
      // When
      const { httpClient } = await renderMyCalendar();

      // Then
      const [first, ...neighbors] = getRequestedStartDates(httpClient);
      expect(first).toBe('2026-11-29');
      expect(neighbors.sort()).toEqual(['2026-11-01', '2026-12-27']);
    });

    it.each([
      { name: '달 가운데 주', date: '2026-12-16', months: ['2026-11-29'] },
      {
        name: '다음 달로 넘어가기 한 주 전',
        date: '2026-12-02',
        months: ['2026-11-01', '2026-11-29'],
      },
    ])('주 보기의 $name에는 붙어 있는 세 주를 덮는 달만 받는다', async ({ date, months }) => {
      // When
      const { httpClient } = await renderMyCalendar({ viewMode: 'week', params: { date } });

      // Then
      expect(getRequestedStartDates(httpClient)).toEqual(months);
    });

    it('날짜를 누르면 그날 할 일을 미리 받고, 이미 받은 날은 묻지 않는다', async () => {
      // Given
      const { httpClient, queryClient } = await renderMyCalendar();
      const heldDate = createDateKey('2026-12-10');
      queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: heldDate }), {
        todos: [],
        hasNext: false,
        nextCursor: null,
      });

      // When
      const user = userEvent.setup();
      await user.press(getDay('2026년 12월 10일'));
      await user.press(getDay('2026년 12월 11일'));

      // Then
      // 할 일 목록 없이 달력만 그려, 할 일 요청은 달력이 미리 받은 것뿐이다
      const requestedDates = httpClient.get.mock.calls
        .filter(([url]) => url === 'v1/todos')
        .map(([, options]) => options?.params?.startDate);
      expect(requestedDates).toEqual(['2026-12-11']);
    });

    it('날짜 칸이 그날 할 일과 끝낸 수, 오늘인지를 읽어 준다', async () => {
      // When
      await renderMyCalendar();

      // Then
      expect(getDay(TODAY_LABEL)).toHaveAccessibilityValue({
        text: '할 일 3개 중 1개 완료, 오늘',
      });
      expect(getDay('2026년 12월 24일')).toHaveAccessibilityValue({
        text: '할 일 2개 중 2개 완료',
      });
      expect(getDay('2026년 12월 23일')).not.toHaveAccessibilityValue({ text: /.+/ });
    });

    it('받지 못하면 날짜는 그대로 두고 안내를 보이며, 앞뒤 달은 묻지 않고 다시 시도하면 채운다', async () => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockResolvedValue(fail(createTodoApiError({ code: ErrorCode.SYS_0001 })));
      await renderMyCalendar({ httpClient });
      const failedMonths = uniq(getRequestedStartDates(httpClient));

      // When
      httpClient.get.mockImplementation(createCompletionServer().get);
      await fireEvent.press(await screen.findByText('다시 시도'));
      await settle();

      // Then
      expect(failedMonths).toEqual(['2026-11-29']);
      expect(screen.queryByText(LOAD_ERROR)).toBeNull();
      expect(getDay(TODAY_LABEL)).toHaveAccessibilityValue({
        text: '할 일 3개 중 1개 완료, 오늘',
      });
    });
  });

  describe('다시 그리기', () => {
    /** 달력 쪽과 날짜 칸을 그릴 때, Skia 그림을 새로 만들 때를 엿본다. 처음 그린 것은 뺀다 */
    async function renderCountedCalendar() {
      const drawPage = jest.spyOn(MyCalendar, 'Page');
      const drawCell = jest.spyOn(CalendarDateCell, 'type');
      const recordPicture = jest.spyOn(Skia, 'PictureRecorder');
      const view = await renderMyCalendar({ params: { date: '2026-12-10' } });
      const initialPages = uniq(drawPage.mock.calls.map(([{ pageKey }]) => pageKey)).sort();
      const clearCounts = () => {
        drawPage.mockClear();
        drawCell.mockClear();
        recordPicture.mockClear();
      };
      clearCounts();

      return {
        ...view,
        initialPages,
        clearCounts,
        getDrawnPages: () => drawPage.mock.calls.map(([{ pageKey }]) => pageKey),
        getDrawnDates: () => drawCell.mock.calls.map(([{ day }]) => day.dateKey),
        countPictures: () => recordPicture.mock.calls.length,
      };
    }

    it('날짜를 누르면 고른 날과 고르던 날의 칸만 다시 그리고 그림은 새로 만들지 않는다', async () => {
      // Given
      const { getDrawnDates, countPictures } = await renderCountedCalendar();

      // When
      await fireEvent.press(getDay('2026년 12월 11일'));
      await settle();

      // Then
      expect(getDrawnDates().sort()).toEqual(['2026-12-10', '2026-12-11']);
      expect(countPictures()).toBe(0);
    });

    it('하루를 체크하면 붙어 있는 세 쪽 가운데 그 쪽만, 그 쪽에서도 그날 칸만 다시 그리고 그림은 그날과 쪽 하나씩만 새로 만든다', async () => {
      // Given
      const {
        queryClient,
        initialPages,
        clearCounts,
        getDrawnPages,
        getDrawnDates,
        countPictures,
      } = await renderCountedCalendar();
      await fireEvent.press(getDay('2026년 12월 11일'));
      await settle();
      clearCounts();
      const date: DateKey = createDateKey('2026-12-11');
      queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date }), {
        todos: [createParentTodo({ startDate: date, completed: true })],
        hasNext: false,
        nextCursor: null,
      });

      // When
      await act(async () => syncDailyCompletionWithList(queryClient, { date }));
      await settle();

      // Then
      expect(initialPages).toEqual(['2026-11-01', '2026-12-01', '2027-01-01']);
      expect(uniq(getDrawnPages())).toEqual(['2026-12-01']);
      expect(getDrawnDates()).toEqual([date]);
      expect(getDay('2026년 12월 11일')).toHaveAccessibilityValue({
        text: '할 일 1개 중 1개 완료',
      });
      expect(countPictures()).toBe(2);
    });

    it('메모리가 적은 기기는 보고 있는 쪽의 그림만 올리고, 넘기기 시작하면 옆 쪽의 그림도 올린다', async () => {
      // Given
      const before = countLiveMockPictures();
      await renderMyCalendar({ isLowMemoryDevice: true });
      const shownOnly = countLiveMockPictures() - before;

      // When
      await fireEvent(screen.getByTestId('calendar-pager'), 'scrollBeginDrag');
      await settle();

      // Then
      // 12월 쪽은 세 날과 쪽 그림, 11월 쪽은 30일과 쪽 그림이다. 1월 쪽에는 할 일이 없다
      expect(shownOnly).toBe(4);
      expect(countLiveMockPictures() - before).toBe(6);
    });

    it('주·월·한 해를 되풀이해 여닫아도 닫으면 그림이 처음 수로 돌아온다', async () => {
      // Given
      const before = countLiveMockPictures();
      const views: RenderMyCalendarOptions[] = [
        { viewMode: 'week' },
        { viewMode: 'month' },
        { params: { view: 'year' } },
      ];

      // When
      for (const options of [...views, ...views]) {
        const { unmount } = await renderMyCalendar(options);
        await unmount();
      }

      // Then
      expect(countLiveMockPictures()).toBe(before);
    });
  });

  describe('한 해 보기', () => {
    it('한 해를 한 번에 묻고 달마다 다 한 날의 수를 읽어 준다', async () => {
      // Given
      const { httpClient } = await renderMyCalendar();

      // When
      await fireEvent.press(screen.getByRole('tab', { name: '년 보기' }));
      await settle();

      // Then
      expect(router.setParams).toHaveBeenLastCalledWith({ view: 'year' });
      expect(screen.getByText('2026년')).toBeOnTheScreen();
      expect(getDay('12월, 다 한 날 1일')).toBeOnTheScreen();
      expect(getDay('10월')).toBeOnTheScreen();
      expect(getRequestedStartDates(httpClient).at(-1)).toBe('2026-01-01');
    });

    it('주 보기를 쓰던 사람도 달을 누르면 그 달 전체를 월 보기로 연다', async () => {
      // Given
      await renderMyCalendar({ viewMode: 'week', params: { view: 'year' } });

      // When
      await fireEvent.press(getDay('11월, 다 한 날 1일'));
      await settle();

      // Then
      expect(router.setParams).toHaveBeenLastCalledWith({ view: undefined, date: '2026-11-01' });
      expect(getDay('2026년 11월 1일')).toBeSelected();
      expect(getDay('2026년 11월 18일')).toBeOnTheScreen();
    });

    it('이번 달을 누르면 주소에서 날짜를 지워 오늘을 고른다', async () => {
      // Given
      await renderMyCalendar({ params: { view: 'year', date: '2026-03-02' } });

      // When
      await fireEvent.press(getDay('12월, 다 한 날 1일'));
      await settle();

      // Then
      expect(router.setParams).toHaveBeenLastCalledWith({ view: undefined, date: undefined });
      expect(getDay(TODAY_LABEL)).toBeSelected();
    });

    it('이전 해로 넘기면 그해를 새로 묻고, 받기 전에는 올해 표시를 남기지 않는다', async () => {
      // Given
      const { httpClient } = await renderMyCalendar({ params: { view: 'year' } });
      httpClient.get.mockReturnValue(new Promise(() => undefined));

      // When
      await fireEvent.press(screen.getByRole('button', { name: '이전 해' }));
      await settle();

      // Then
      expect(router.setParams).toHaveBeenLastCalledWith({ date: '2025-12-25' });
      expect(getRequestedStartDates(httpClient).at(-1)).toBe('2025-01-01');
      expect(getDay('12월')).toBeOnTheScreen();
    });

    it.each<{ viewMode: CalendarViewMode; shown: string }>([
      { viewMode: 'week', shown: '다음 주' },
      { viewMode: 'month', shown: '다음 달' },
    ])(
      'Android 뒤로 가기는 화면을 떠나지 않고 보던 $viewMode 보기로 돌아간다',
      async (testCase) => {
        // Given
        const androidBack = givenAndroidBack();
        await renderMyCalendar({ viewMode: testCase.viewMode, params: { view: 'year' } });

        // When
        const isHandled = await androidBack.press();
        await settle();

        // Then
        await waitFor(() =>
          expect(screen.getByRole('button', { name: testCase.shown })).toBeOnTheScreen(),
        );
        expect(isHandled).toBe(true);
      },
    );
  });
});
