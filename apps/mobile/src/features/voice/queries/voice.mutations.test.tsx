import { ErrorCode } from '@aido/api/errors';
import { PLAN_CATALOG } from '@aido/api/vocabulary';
import type { ApiError } from '@src/core/errors/api-error';
import '@src/shared/i18n/init';
import { fail, type Result } from '@src/core/errors/result';
import {
  createEntitlementSnapshot,
  createFeatureQuotaDto,
  createLimitApiError,
} from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import { toInstant } from '@src/shared/date/instant';
import { NetworkError } from '@src/shared/errors';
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

import type { PlannedTodo } from '../domains/planned-action.model';
import {
  useApplyActionPlanMutationOptions,
  useCreateQuickPlanMutationOptions,
} from './voice.mutations';

const TODO_ACTION: PlannedTodo = {
  type: 'create-todo',
  actionId: 'todo-1',
  title: '운동',
  startDate: createDateKey('2026-11-05'),
  endDate: null,
  scheduledTime: null,
  repeat: null,
  visibility: null,
  priority: 'NONE',
  reminderMinutes: null,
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

describe('useCreateQuickPlanMutationOptions', () => {
  const FREE_LIMIT = PLAN_CATALOG.AI_PARSE.free;

  interface QuickPlanProbeProps {
    signal?: AbortSignal;
  }

  function QuickPlanProbe(options: QuickPlanProbeProps) {
    const mutation = useMutation(useCreateQuickPlanMutationOptions());

    return (
      <Button
        onPress={() =>
          mutation.mutate({
            input: {
              text: '내일 장보기',
              source: 'quick-voice',
              spokenAt: toInstant('2026-11-05T03:00:00.000Z'),
            },
            fingerprint: 'f',
            idempotencyKey: 'key-1',
            ...options,
          })
        }
      >
        나누기
      </Button>
    );
  }

  /** 앱은 아직 한 번 남았다고 알고 있다 */
  async function renderQuickPlan(error: unknown, options: QuickPlanProbeProps = {}) {
    const httpClient = createHttpClientStub();
    httpClient.post.mockRejectedValue(error);
    const queryClient = createTestQueryClient();
    const queryKey = ENTITLEMENT_QUERY_KEYS.snapshot();
    queryClient.setQueryData(
      queryKey,
      createEntitlementSnapshot({ used: { AI_PARSE: FREE_LIMIT - 1 } }),
    );
    await renderScreen(<QuickPlanProbe {...options} />, {
      di: createTestDi({ ports: { httpClient, queryClient } }),
    });
    await fireEvent.press(screen.getByText('나누기'));

    return {
      findRemainingCount: () => {
        const snapshot = queryClient.getQueryData(queryKey);
        return snapshot == null ? null : EntitlementPolicy.findRemainingCount(snapshot, 'AI_PARSE');
      },
      isAskedAgain: () => queryClient.getQueryState(queryKey)?.isInvalidated,
    };
  }

  it('다른 기기가 마지막 횟수를 먼저 써 한도로 막히면 답에 실린 0번으로 고친다', async () => {
    // When
    const { findRemainingCount, isAskedAgain } = await renderQuickPlan(
      createLimitApiError(ErrorCode.AI_1303, {
        charged: false,
        featureQuota: createFeatureQuotaDto('AI_PARSE', { used: FREE_LIMIT }),
      }),
    );

    // Then
    await waitFor(() => expect(findRemainingCount()).toBe(0));
    expect(isAskedAgain()).toBe(false);
  });

  it('답에 횟수가 없는 실패면 스스로 빼거나 더하지 않고 서버에 다시 묻는다', async () => {
    // When
    const { findRemainingCount, isAskedAgain } = await renderQuickPlan(new NetworkError());

    // Then
    await waitFor(() => expect(isAskedAgain()).toBe(true));
    expect(findRemainingCount()).toBe(1);
  });

  it('사용자가 끊은 요청도 횟수를 믿지 않고 다음에 다시 받게 한다', async () => {
    // When
    const { isAskedAgain } = await renderQuickPlan(new Error('aborted'), {
      signal: AbortSignal.abort(),
    });

    // Then
    await waitFor(() => expect(isAskedAgain()).toBe(true));
  });
});
