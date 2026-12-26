import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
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

import TodoCategoryCreateSheetScreen from '../../../../../app/(app)/todo-categories/new';
import { CATEGORY_COLOR_OPTIONS } from '../constants/todo-category.constants';
import { TODO_CATEGORY_QUERY_KEYS } from '../queries/todo-category-query-keys';
import {
  createTodoCategoryApiError,
  createTodoCategoryDto,
  createTodoCategoryWithCount,
} from './todo-category.fixtures';

const NAME_PLACEHOLDER = '카테고리 이름을 입력해주세요';
const DUPLICATE_NAME_MESSAGE = '같은 이름의 카테고리가 이미 있어요';
/** 토스트가 서버 문구를 그대로 띄우는지 가려내려고 칸 문구와 다르게 둔다 */
const SERVER_MESSAGE = '같은 이름의 카테고리가 있어요';

async function renderCreateRoute() {
  const httpClient = createHttpClientStub();
  httpClient.post.mockResolvedValue(
    ok({ message: 'ok', category: createTodoCategoryDto({ id: 2, name: '운동' }) }),
  );
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser());
  queryClient.setQueryData(ENTITLEMENT_QUERY_KEYS.snapshot(), createEntitlementSnapshot());
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: [createTodoCategoryWithCount({ id: 1, name: '할 일' })],
  });

  const analytics = createAnalyticsStub();

  await renderScreen(<TodoCategoryCreateSheetScreen />, {
    withLocalDate: true,
    di: createTestDi({ ports: { httpClient, queryClient, analytics } }),
  });
  await layoutSheetRoute();

  return { httpClient, analytics };
}

describe('TodoCategoryCreateSheetScreen', () => {
  setupFakeTimersPerTest();

  it('이름을 적고 색을 고른 뒤 확인하면 그 이름과 색, 이름에 어울리는 그림으로 한 번 만들고 한 번 남긴다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient, analytics } = await renderCreateRoute();
    await user.type(await screen.findByPlaceholderText(NAME_PLACEHOLDER), '운동');
    await user.press(
      screen.getByRole('radio', { name: `색상 3/${String(CATEGORY_COLOR_OPTIONS.length)}` }),
    );

    // When
    await user.press(screen.getByRole('button', { name: '추가하기' }));

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(httpClient.post).toHaveBeenCalledWith('v1/todo-categories', {
      name: '운동',
      color: CATEGORY_COLOR_OPTIONS[2],
      icon: 'paw',
    });
    expect(getTrackedEvents(analytics, 'category_created')).toHaveLength(1);
  });

  it('이름이 비면 추가하기가 꺼지고, 키보드 완료로 보내도 요청 없이 이름 칸에 안내가 보인다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderCreateRoute();
    const input = await screen.findByPlaceholderText(NAME_PLACEHOLDER);

    // When
    await user.type(input, ' ', { submitEditing: true });
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(screen.getByRole('button', { name: '추가하기' })).toBeDisabled();
    expect(await screen.findByText('카테고리 이름을 입력해주세요')).toBeOnTheScreen();
    expect(httpClient.post).not.toHaveBeenCalled();
  });

  it('그림을 고른 뒤에는 이름을 바꿔도 고른 그림으로 만든다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderCreateRoute();
    const input = await screen.findByPlaceholderText(NAME_PLACEHOLDER);
    await user.type(input, '운동');
    expect(screen.getByRole('radio', { name: '발바닥' })).toBeChecked();

    // When
    await user.press(screen.getByRole('radio', { name: '우유' }));
    await user.clear(input);
    await user.type(input, '장보기');
    await user.press(screen.getByRole('button', { name: '추가하기' }));

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({ name: '장보기', icon: 'milk' });
  });

  it('이미 있는 이름을 적으면 보내기 전에 알린다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderCreateRoute();

    // When
    await user.type(await screen.findByPlaceholderText(NAME_PLACEHOLDER), '할 일');

    // Then
    expect(screen.getByText(DUPLICATE_NAME_MESSAGE)).toBeOnTheScreen();
  });

  it('다른 기기에서 만든 같은 이름이라 거절되면 이름 칸에만 알리고, 고치면 다시 보낼 수 있다', async () => {
    // Given
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { httpClient } = await renderCreateRoute();
    httpClient.post.mockResolvedValueOnce(
      fail(
        createTodoCategoryApiError({
          code: ErrorCode.TODO_CATEGORY_0853,
          message: SERVER_MESSAGE,
          status: 409,
        }),
      ),
    );
    const input = await screen.findByPlaceholderText(NAME_PLACEHOLDER);
    await user.type(input, '여행');

    // When
    await user.press(screen.getByRole('button', { name: '추가하기' }));

    // Then
    expect(await screen.findByText(DUPLICATE_NAME_MESSAGE)).toBeOnTheScreen();
    expect(screen.queryByText(SERVER_MESSAGE)).toBeNull();
    expect(input).toHaveDisplayValue('여행');

    // When
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    await user.type(input, '2');

    // Then
    expect(screen.queryByText(DUPLICATE_NAME_MESSAGE)).toBeNull();
    expect(screen.getByRole('button', { name: '추가하기' })).toBeEnabled();

    // When
    await user.press(screen.getByRole('button', { name: '추가하기' }));

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
    expect(httpClient.post.mock.calls[1]?.[1]).toMatchObject({ name: '여행2' });
  });
});
