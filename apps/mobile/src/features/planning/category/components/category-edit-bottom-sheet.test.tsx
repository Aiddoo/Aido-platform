import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import {
  createHttpClientStub,
  createPendingResponse,
  createTestDi,
  createTestQueryClient,
  deliverQueryNotifications,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  createTodoCategoryDto,
  createTodoCategoryWithCount,
} from '../__tests__/todo-category.fixtures';
import { TODO_CATEGORY_QUERY_KEYS } from '../queries/todo-category-query-keys';
import { CategoryEditBottomSheet } from './category-edit-bottom-sheet';

const CATEGORY_ID = 3;

async function renderEditSheet({
  categoryId = CATEGORY_ID,
  httpClient = createHttpClientStub(),
} = {}) {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: [createTodoCategoryWithCount({ id: CATEGORY_ID, name: '운동' })],
  });
  jest.mocked(useLocalSearchParams).mockReturnValue({ categoryId: String(categoryId) });

  await renderScreen(<CategoryEditBottomSheet />, {
    di: createTestDi({ ports: { httpClient, queryClient } }),
    withOverlay: true,
  });

  return { queryClient };
}

describe('CategoryEditBottomSheet', () => {
  it('이미 지운 카테고리를 링크로 열면 화면을 막지 않고 시트 route를 떠난다', async () => {
    // When
    await renderEditSheet({ categoryId: 404 });

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  });

  it('저장하는 동안 저장 버튼이 저장 중임을 보인다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    const pending = createPendingResponse(ok(createTodoCategoryDto({ id: CATEGORY_ID })));
    httpClient.patch.mockReturnValue(pending.response);
    await renderEditSheet({ httpClient });
    await fireEvent.changeText(await screen.findByDisplayValue('운동'), '달리기');
    await waitFor(() => expect(screen.getByTestId('category-edit-submit')).toBeEnabled());

    // When
    await fireEvent.press(screen.getByTestId('category-edit-submit'));
    await act(async () => {
      await deliverQueryNotifications();
    });

    // Then
    expect(screen.getByTestId('category-edit-submit')).toBeBusy();
    await act(async () => {
      pending.settle();
    });
  });

  it('칸 오류는 고치는 사이 카테고리를 다시 받아도 남는다', async () => {
    // Given
    const { queryClient } = await renderEditSheet();
    await fireEvent.changeText(await screen.findByDisplayValue('운동'), '');
    expect(await screen.findByText('카테고리 이름을 입력해주세요')).toBeTruthy();

    // When
    await act(async () => {
      queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
        categories: [
          createTodoCategoryWithCount({ id: CATEGORY_ID, name: '운동', color: '#EF4444' }),
        ],
      });
      await deliverQueryNotifications();
    });

    // Then
    expect(screen.getByText('카테고리 이름을 입력해주세요')).toBeTruthy();
  });
});
