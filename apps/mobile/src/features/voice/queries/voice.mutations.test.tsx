import { ErrorCode } from '@aido/api/errors';
import type { ApiError } from '@src/core/errors/api-error';
import '@src/shared/i18n/init';
import { fail, type Result } from '@src/core/errors/result';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import { Button } from '@src/shared/ui';
import {
  createHttpClientStub,
  createTestQueryClient,
  createTestDi,
  createApiError,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { useMutation } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { PlannedAction } from '../domains/planned-action.model';
import { useApplyActionPlanMutationOptions } from './voice.mutations';

const TODO_ACTION: PlannedAction = {
  type: 'create-todo',
  actionId: 'todo-1',
  title: '운동',
  startDate: createDateKey('2026-11-05'),
  endDate: null,
  scheduledTime: null,
  repeat: null,
  visibility: null,
  items: [],
  categoryId: 1,
  duplicateOfTodoId: null,
};

function ApplyProbe() {
  const mutation = useMutation(useApplyActionPlanMutationOptions({}));

  return (
    <Button
      onPress={() =>
        mutation.mutate({
          source: 'quick-voice',
          actions: [TODO_ACTION],
          fallbackCategoryId: 1,
          skippedCount: 0,
          idempotencyKey: 'key-1',
        })
      }
    >
      저장
    </Button>
  );
}

async function renderApply(response: Result<unknown, ApiError>) {
  const httpClient = createHttpClientStub();
  httpClient.post.mockResolvedValue(response);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(TODO_QUERY_KEYS.lists(), []);

  await renderScreen(<ApplyProbe />, {
    di: createTestDi({ ports: { httpClient, queryClient } }),
  });
  await fireEvent.press(screen.getByText('저장'));

  return { queryClient };
}

describe('useApplyActionPlanMutationOptions', () => {
  it('저장 응답이 실패로 와도 서버에 저장됐을 수 있어 할 일 목록을 다시 받게 표시한다', async () => {
    // When
    const { queryClient } = await renderApply(
      fail(createApiError(ErrorCode.SYS_0001, { message: '서버 오류' })),
    );

    // Then
    await waitFor(() =>
      expect(queryClient.getQueryState(TODO_QUERY_KEYS.lists())?.isInvalidated).toBe(true),
    );
  });
});
