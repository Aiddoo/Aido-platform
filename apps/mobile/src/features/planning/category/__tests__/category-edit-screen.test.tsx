import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createTestDi,
  createTestQueryClient,
  setupFakeTimersPerTest,
  getTrackedEvents,
} from '@src/testing/core';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import TodoCategoryEditSheetRoute from '../../../../../app/(app)/todo-categories/[categoryId]/edit';
import { CATEGORY_COLOR_OPTIONS } from '../constants/todo-category.constants';
import { TODO_CATEGORY_QUERY_KEYS } from '../queries/todo-category-query-keys';
import {
  createTodoCategoryApiError,
  createTodoCategoryDeletionPreviewDto,
  createTodoCategoryDto,
  createTodoCategoryWithCount,
} from './todo-category.fixtures';

const CATEGORY_ID = 3;
const DUPLICATE_NAME_MESSAGE = '같은 이름의 카테고리가 이미 있어요';
/** 토스트가 서버 문구를 그대로 띄우는지 가려내려고 칸 문구와 다르게 둔다 */
const SERVER_MESSAGE = '같은 이름의 카테고리가 있어요';

async function renderEditRoute() {
  const httpClient = createHttpClientStub();
  httpClient.patch.mockResolvedValue(
    ok({ message: 'ok', category: createTodoCategoryDto({ id: CATEGORY_ID, name: '운동' }) }),
  );
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: [
      createTodoCategoryWithCount({
        id: CATEGORY_ID,
        name: '운동',
        color: CATEGORY_COLOR_OPTIONS[0],
      }),
    ],
  });
  jest.mocked(useLocalSearchParams).mockReturnValue({ categoryId: String(CATEGORY_ID) });

  const analytics = createAnalyticsStub();

  await renderScreen(<TodoCategoryEditSheetRoute />, {
    di: createTestDi({ ports: { httpClient, queryClient, analytics } }),
  });
  await layoutSheetRoute();
  await screen.findByDisplayValue('운동');

  return { httpClient, analytics };
}

describe('TodoCategoryEditSheetRoute', () => {
  setupFakeTimersPerTest();

  it('이름과 색을 고쳐 확인을 두 번 눌러도 고친 이름과 색으로 한 번 보내고 한 번 남긴다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient, analytics } = await renderEditRoute();
    await user.clear(screen.getByDisplayValue('운동'));
    await user.type(screen.getByPlaceholderText('카테고리 이름을 입력해주세요'), '헬스');
    await user.press(
      screen.getByRole('radio', { name: `색상 5/${String(CATEGORY_COLOR_OPTIONS.length)}` }),
    );

    // When
    await user.press(screen.getByRole('button', { name: '저장' }));
    await user.press(screen.getByRole('button', { name: '저장' }));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(httpClient.patch).toHaveBeenCalledWith(`v1/todo-categories/${String(CATEGORY_ID)}`, {
      name: '헬스',
      color: CATEGORY_COLOR_OPTIONS[4],
    });
    // 고르지 않은 그림은 보내지 않는다
    expect(httpClient.patch.mock.calls[0]?.[1]).not.toHaveProperty('icon');
    expect(getTrackedEvents(analytics, 'category_updated')).toHaveLength(1);
  });

  it('바꾸지 않고 확인하면 요청을 보내지 않는다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderEditRoute();

    // When
    await user.press(screen.getByRole('button', { name: '저장' }));
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(httpClient.patch).not.toHaveBeenCalled();
  });

  it('같은 이름이 있어 거절되면 이름 칸에만 알리고 적은 이름이 남아 고쳐 다시 보낼 수 있다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderEditRoute();
    httpClient.patch.mockResolvedValueOnce(
      fail(
        createTodoCategoryApiError({
          code: ErrorCode.TODO_CATEGORY_0853,
          message: SERVER_MESSAGE,
          status: 409,
        }),
      ),
    );
    await user.type(screen.getByDisplayValue('운동'), ' 기록');

    // When
    await user.press(screen.getByRole('button', { name: '저장' }));

    // Then
    expect(await screen.findByText(DUPLICATE_NAME_MESSAGE)).toBeOnTheScreen();
    // 실패한 값을 캐시에서 되돌리며 폼을 다시 맞춘 뒤에도 칸 오류가 남는다
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(screen.getByText(DUPLICATE_NAME_MESSAGE)).toBeOnTheScreen();
    expect(screen.queryByText(SERVER_MESSAGE)).toBeNull();
    expect(screen.getByDisplayValue('운동 기록')).toBeOnTheScreen();

    // When
    await user.type(screen.getByDisplayValue('운동 기록'), '2');
    await user.press(screen.getByRole('button', { name: '저장' }));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(2));
    expect(httpClient.patch.mock.calls[1]?.[1]).toMatchObject({ name: '운동 기록2' });
  });

  it('그림만 바꿔도 이름·색과 함께 고른 그림을 보낸다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderEditRoute();

    // When
    await user.press(screen.getByRole('radio', { name: '고양이' }));
    await user.press(screen.getByRole('button', { name: '저장' }));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
    expect(httpClient.patch).toHaveBeenCalledWith(`v1/todo-categories/${String(CATEGORY_ID)}`, {
      name: '운동',
      color: CATEGORY_COLOR_OPTIONS[0],
      icon: 'cat',
    });
  });

  it('카테고리 삭제를 누르면 남는 할 일을 미리 받으며 이 시트를 삭제 확인으로 바꾼다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderEditRoute();
    httpClient.get.mockResolvedValue(
      ok(createTodoCategoryDeletionPreviewDto({ categoryId: CATEGORY_ID })),
    );

    // When
    await user.press(screen.getByTestId('category-edit-delete'));
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(httpClient.get).toHaveBeenCalledWith('v1/todo-categories/3/deletion-preview', {
      signal: expect.any(AbortSignal),
    });
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/todo-categories/[categoryId]/delete',
      params: { categoryId: CATEGORY_ID },
    });
  });
});
