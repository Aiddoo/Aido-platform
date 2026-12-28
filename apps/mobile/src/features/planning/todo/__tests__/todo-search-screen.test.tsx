import '@src/shared/i18n/init';
import { searchTodosResponseSchema, type Todo as TodoDto } from '@aido/api/contracts/todo/v1';
import { ErrorCode } from '@aido/api/errors';
import { TodoReminderProvider } from '@src/bootstrap/providers/todo-reminder-provider';
import { fail, ok } from '@src/core/errors/result';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import {
  createAnalyticsStub,
  createApiError,
  createMemoryObservableSyncStorage,
  createPendingResponse,
  createRouteParamsFake,
  createTestDi,
  getTrackedEvents,
  setupViewMeasurePerTest,
} from '@src/testing/core';
import { layoutOpenMenu } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import TodoSearchScreen from '../../../../../app/(app)/(tabs)/(todos)/search';
import { createTodoDto } from './todo.fixtures';
import { countGetRequests, createTodoServer, TODAY, TODAY_NOON } from './todo.test-utils';

const SEARCH_PATH = 'v1/todos/search';
const SEARCH_DEBOUNCE_MS = 300;

const GROCERY = createTodoDto({ id: 1, title: '장보기', startDate: TODAY });

function createSearchDto(items: TodoDto[]) {
  return searchTodosResponseSchema.parse({
    items,
    pagination: { nextCursor: null, hasNext: false, size: 20 },
  });
}

async function renderSearch({
  httpClient = createTodoServer({ get: { [SEARCH_PATH]: ok(createSearchDto([GROCERY])) } }),
  syncStorage = createMemoryObservableSyncStorage(),
} = {}) {
  const analytics = createAnalyticsStub();
  await renderScreen(
    <TodoReminderProvider>
      <TodoSearchScreen />
    </TodoReminderProvider>,
    {
      di: createTestDi({ ports: { httpClient, analytics, syncStorage } }),
      withLocalDate: true,
      withOverlay: true,
    },
  );
  // 내 정보를 받아야 이 계정의 최근 검색어를 읽고 쓴다
  await waitFor(() => expect(countGetRequests(httpClient)['v1/auth/me']).toBe(1));

  return { httpClient, analytics };
}

function typeQuery(query: string) {
  return fireEvent.changeText(screen.getByRole('search'), query);
}

function submitQuery() {
  return fireEvent(screen.getByRole('search'), 'submitEditing');
}

function waitForDebounce() {
  return act(() => jest.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS));
}

describe('TodoSearchScreen', () => {
  setupFakeTimersPerTest({ now: TODAY_NOON });
  // 정렬 메뉴는 누른 칸을 재야 열린다
  setupViewMeasurePerTest({ measure: [0, 0, 120, 44, 250, 160] });

  it('입력이 멈추고 300ms가 지나면 마지막 검색어로 한 번만 찾는다', async () => {
    // Given
    const { httpClient } = await renderSearch();
    await typeQuery('장');
    await act(() => jest.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1));

    // When
    await typeQuery(' 장보 ');
    await waitForDebounce();

    // Then
    expect(await screen.findByTestId('todo-search-result-1')).toBeOnTheScreen();
    expect(countGetRequests(httpClient)[SEARCH_PATH]).toBe(1);
    expect(httpClient.get).toHaveBeenCalledWith(
      SEARCH_PATH,
      expect.objectContaining({ params: { q: '장보', sort: 'LATEST', cursor: undefined } }),
    );
  });

  it('앱 알림이 꺼지면 검색한 할 일 중 아직 끝나지 않은 시간 일정에만 꺼짐을 읽는다', async () => {
    // Given
    const completed = createTodoDto({
      id: 2,
      title: '장보기 완료',
      startDate: TODAY,
      completed: true,
    });
    const httpClient = createTodoServer({
      get: {
        'v1/auth/preference': ok(createPreferenceDto({ pushEnabled: false })),
        [SEARCH_PATH]: ok(createSearchDto([GROCERY, completed])),
      },
    });
    await renderSearch({ httpClient });

    // When
    await typeQuery('장보기');
    await waitForDebounce();

    // Then
    await screen.findByTestId('todo-search-result-2');
    expect(await screen.findByLabelText(/장보기,.*알림 꺼짐/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/장보기 완료.*알림 꺼짐/)).toBeNull();
  });

  it('새 검색어의 결과를 받는 동안 앞 결과를 그대로 보인다', async () => {
    // Given
    const pending = createPendingResponse(ok(createSearchDto([])));
    const responses = [
      () => Promise.resolve(ok(createSearchDto([GROCERY]))),
      () => pending.response,
    ];
    const httpClient = createTodoServer({
      get: {
        [SEARCH_PATH]: () => responses.shift()?.() ?? Promise.resolve(ok(createSearchDto([]))),
      },
    });
    await renderSearch({ httpClient });
    await typeQuery('장');
    await waitForDebounce();
    await screen.findByTestId('todo-search-result-1');

    // When
    await typeQuery('운동');
    await waitForDebounce();

    // Then
    expect(countGetRequests(httpClient)[SEARCH_PATH]).toBe(2);
    expect(screen.getByTestId('todo-search-result-1')).toBeOnTheScreen();

    // When
    await act(async () => pending.settle());

    // Then
    expect(await screen.findByText('‘운동’ 검색 결과가 없어요')).toBeOnTheScreen();
  });

  it('앞 검색어의 답을 받기 전에 다시 치면 앞 요청을 멈추고, 늦게 온 답이 새 결과를 덮지 않는다', async () => {
    // Given
    const late = createPendingResponse(ok(createSearchDto([GROCERY])));
    const workout = createTodoDto({ id: 2, title: '운동', startDate: TODAY });
    const responses = [() => late.response, async () => ok(createSearchDto([workout]))];
    const httpClient = createTodoServer({
      get: {
        [SEARCH_PATH]: () => responses.shift()?.() ?? Promise.resolve(ok(createSearchDto([]))),
      },
    });
    await renderSearch({ httpClient });
    await typeQuery('장');
    await waitForDebounce();

    // When
    await typeQuery('운동');
    await waitForDebounce();
    await screen.findByTestId('todo-search-result-2');
    await act(async () => late.settle());

    // Then
    const [first, second] = httpClient.get.mock.calls.filter(([path]) => path === SEARCH_PATH);
    expect(first?.[1]?.signal?.aborted).toBe(true);
    expect(second?.[1]?.signal?.aborted).toBe(false);
    expect(screen.getByTestId('todo-search-result-2')).toBeOnTheScreen();
    expect(screen.queryByTestId('todo-search-result-1')).toBeNull();
  });

  it('순서를 바꾸면 고른 순서로 첫 쪽부터 다시 받아 서버가 준 차례대로 보인다', async () => {
    // Given
    createRouteParamsFake();
    const { httpClient } = await renderSearch();
    await typeQuery('장');
    await waitForDebounce();
    await screen.findByTestId('todo-search-result-1');

    // When
    await fireEvent.press(screen.getByRole('button', { name: '정렬, 최근에 만든 순' }));
    // 메뉴 항목은 그려진 자리를 재야 눌린다
    const scheduledDateItem = await screen.findByRole('menuitem', { name: '날짜순' });
    await layoutOpenMenu({ x: 0, y: 240, width: 200, height: 88 });
    await fireEvent.press(scheduledDateItem);

    // Then
    expect(await screen.findByRole('button', { name: '정렬, 날짜순' })).toBeOnTheScreen();
    await waitFor(() => expect(countGetRequests(httpClient)[SEARCH_PATH]).toBe(2));
    expect(httpClient.get).toHaveBeenLastCalledWith(
      SEARCH_PATH,
      expect.objectContaining({
        params: { q: '장', sort: 'SCHEDULED_DATE', cursor: undefined },
      }),
    );
  });

  it('검색어 100자를 넘는 글자는 칸에 담지 않고 한 줄로 알린다', async () => {
    // Given
    await renderSearch();
    await typeQuery('가'.repeat(99));
    expect(screen.queryByText('검색어는 100자까지 적을 수 있어요')).toBeNull();

    // When
    await typeQuery('가'.repeat(101));

    // Then
    expect(screen.getByRole('search').props.value).toBe('가'.repeat(100));
    expect(screen.getByText('검색어는 100자까지 적을 수 있어요')).toBeOnTheScreen();
  });

  it('찾은 할 일이 없으면 찾던 말을 제목으로 채워 할 일 추가를 연다', async () => {
    // Given
    const httpClient = createTodoServer({ get: { [SEARCH_PATH]: ok(createSearchDto([])) } });
    await renderSearch({ httpClient });
    await typeQuery('비행기');
    await waitForDebounce();

    // When
    await fireEvent.press(await screen.findByRole('button', { name: '할 일로 추가하기' }));

    // Then
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/todo/new',
      params: { date: TODAY, title: '비행기' },
    });
  });

  it('목록 끝에 닿으면 앞 쪽의 커서로 다음 쪽을 한 번 받아 아래에 붙인다', async () => {
    // Given
    const pages = [
      searchTodosResponseSchema.parse({
        items: [GROCERY],
        pagination: { nextCursor: GROCERY.id, hasNext: true, size: 20 },
      }),
      createSearchDto([createTodoDto({ id: 2, title: '장난감 정리', startDate: TODAY })]),
    ];
    const httpClient = createTodoServer({
      get: { [SEARCH_PATH]: async () => ok(pages.shift() ?? createSearchDto([])) },
    });
    await renderSearch({ httpClient });
    await typeQuery('장');
    await waitForDebounce();
    const firstRow = await screen.findByTestId('todo-search-result-1');

    // When
    await fireEvent(firstRow, 'endReached');

    // Then
    expect(await screen.findByTestId('todo-search-result-2')).toBeOnTheScreen();
    expect(screen.getByTestId('todo-search-result-1')).toBeOnTheScreen();
    expect(countGetRequests(httpClient)[SEARCH_PATH]).toBe(2);
    expect(httpClient.get).toHaveBeenLastCalledWith(
      SEARCH_PATH,
      expect.objectContaining({ params: expect.objectContaining({ q: '장', cursor: 1 }) }),
    );
  });

  it('검색을 누른 말만 최근 검색어로 남고, 누르면 바로 다시 찾고 지울 수 있다', async () => {
    // Given
    const { httpClient } = await renderSearch();
    await typeQuery('장');
    await waitForDebounce();
    await typeQuery('장보기');
    await submitQuery();
    await screen.findByTestId('todo-search-result-1');

    // When
    await typeQuery('');

    // Then
    expect(screen.getByRole('button', { name: '장보기' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '장' })).toBeNull();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '장보기' }));

    // Then
    expect(await screen.findByTestId('todo-search-result-1')).toBeOnTheScreen();
    expect(screen.getByRole('search').props.value).toBe('장보기');
    expect(countGetRequests(httpClient)[SEARCH_PATH]).toBe(2);

    // When
    await typeQuery('');
    await fireEvent.press(screen.getByRole('button', { name: '최근 검색어 ‘장보기’ 삭제' }));

    // Then
    expect(screen.getByText('할 일을 제목으로 찾아보세요')).toBeOnTheScreen();

    // When
    const [undo] = await screen.findAllByText('되돌리기');
    if (undo == null) {
      throw new Error('되돌리기 버튼이 없습니다');
    }
    await fireEvent.press(undo);

    // Then
    expect(await screen.findByRole('button', { name: '장보기' })).toBeOnTheScreen();
  });

  it('최근 검색어가 둘 이상일 때만 모두 삭제를 두고, 확인한 뒤에 지운다', async () => {
    // Given
    await renderSearch();
    await typeQuery('장보기');
    await submitQuery();
    await typeQuery('');
    expect(screen.queryByRole('button', { name: '모두 삭제' })).toBeNull();
    await typeQuery('운동');
    await submitQuery();
    await typeQuery('');

    // When
    await fireEvent.press(screen.getByRole('button', { name: '모두 삭제' }));

    // Then
    expect(await screen.findByText('최근 검색어를 모두 삭제할까요?')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '장보기' })).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));

    // Then
    expect(await screen.findByText('할 일을 제목으로 찾아보세요')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '장보기' })).toBeNull();
  });

  it('결과를 누르면 상세를 열고 검색어 없이 결과 수만 남긴다', async () => {
    // Given
    const { analytics } = await renderSearch();
    await typeQuery('장보기');
    await waitForDebounce();

    // When
    await fireEvent.press(await screen.findByTestId('todo-search-result-1'));

    // Then
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/todo/[todoId]',
      params: { todoId: 1 },
    });
    expect(getTrackedEvents(analytics, 'todo_search_result_tapped')).toEqual([{ result_count: 1 }]);
  });

  it('결과의 체크를 누르면 바로 완료로 보이고, 실패하면 되돌린다', async () => {
    // Given
    const { httpClient } = await renderSearch();
    const pending = createPendingResponse(fail(createApiError(ErrorCode.TODO_0801)));
    httpClient.patch.mockReturnValue(pending.response);
    await typeQuery('장보기');
    await waitForDebounce();
    const checkbox = await screen.findByTestId('todo-checkbox-1');

    // When
    await fireEvent.press(checkbox);

    // Then
    await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).toBeChecked());

    // When
    await act(async () => pending.settle());

    // Then
    await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).not.toBeChecked());
  });

  it('찾지 못하면 다시 시도할 수 있는 오류 화면을 보인다', async () => {
    // Given
    const httpClient = createTodoServer({
      get: { [SEARCH_PATH]: fail(createApiError(ErrorCode.SYS_0001)) },
    });
    await renderSearch({ httpClient });

    // When
    await typeQuery('장보기');
    await waitForDebounce();

    // Then
    expect(await screen.findByText('검색 결과를 불러오지 못했어요')).toBeOnTheScreen();
  });
});
