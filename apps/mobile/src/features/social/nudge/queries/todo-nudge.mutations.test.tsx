import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import { createTodoDetails } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import {
  createFriendDto,
  createFriendsListDto,
} from '@src/features/social/friend/__tests__/friend.fixtures';
import type { FriendUser } from '@src/features/social/friend/domains/friend.model';
import { useGetFriendsInfiniteQueryOptions } from '@src/features/social/friend/queries/friend.queries';
import {
  createHttpClientStub,
  createPendingResponse,
  createTestDi,
  createTestQueryClient,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react-native';
import { noop } from 'es-toolkit';

import {
  createNudgeInteraction,
  createNudgeInteractionDto,
} from '../__tests__/nudge-interaction.fixtures';
import {
  createNudgeApiError,
  createSendRemindNudgeResponseDto,
} from '../__tests__/todo-nudge.fixtures';
import { TODO_NUDGE_QUERY_KEYS } from './todo-nudge-query-keys';
import {
  useReplyToNudgeMutationOptions,
  useSendRemindNudgeMutationOptions,
  useSendTodoNudgeMutationOptions,
} from './todo-nudge.mutations';

const NUDGE_ID = 1;

function seedInteractions() {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(
    TODO_NUDGE_QUERY_KEYS.interaction({ nudgeId: NUDGE_ID }),
    createNudgeInteraction({ id: NUDGE_ID }),
  );
  queryClient.setQueryData(TODO_NUDGE_QUERY_KEYS.interactionAvailability(), true);
  queryClient.setQueryData(TODO_NUDGE_QUERY_KEYS.interactionList({ direction: 'received' }), {
    pages: [],
    pageParams: [],
  });
  return queryClient;
}

function isInvalidated(
  queryClient: ReturnType<typeof createTestQueryClient>,
  queryKey: readonly unknown[],
) {
  return queryClient.getQueryState(queryKey)?.isInvalidated ?? false;
}

describe('useReplyToNudgeMutationOptions', () => {
  it('답장하면 응답을 상세에 쓰고 상세는 다시 받지 않으며 목록·답장 가능 여부만 다시 받는다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.put.mockResolvedValue(ok(createNudgeInteractionDto({ replyKind: 'STARTING' })));
    const queryClient = seedInteractions();
    const { result } = await renderScreenHook(() => useMutation(useReplyToNudgeMutationOptions()), {
      di: createTestDi({ ports: { httpClient, queryClient } }),
    });

    // When
    await act(async () => {
      await result.current.mutateAsync({ nudgeId: NUDGE_ID, input: { replyKind: 'STARTING' } });
    });

    // Then
    const detailKey = TODO_NUDGE_QUERY_KEYS.interaction({ nudgeId: NUDGE_ID });
    expect(queryClient.getQueryData(detailKey)?.replyKind).toBe('STARTING');
    expect(isInvalidated(queryClient, detailKey)).toBe(false);
    expect(
      isInvalidated(queryClient, TODO_NUDGE_QUERY_KEYS.interactionList({ direction: 'received' })),
    ).toBe(true);
    expect(isInvalidated(queryClient, TODO_NUDGE_QUERY_KEYS.interactionAvailability())).toBe(true);
  });

  it('답장이 실패하면 상세도 서버 값으로 다시 받는다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.put.mockResolvedValue(
      fail(createNudgeApiError({ code: ErrorCode.NUDGE_1105, status: 404 })),
    );
    const queryClient = seedInteractions();
    const { result } = await renderScreenHook(() => useMutation(useReplyToNudgeMutationOptions()), {
      di: createTestDi({ ports: { httpClient, queryClient } }),
    });

    // When
    await act(async () => {
      await result.current
        .mutateAsync({ nudgeId: NUDGE_ID, input: { replyKind: 'STARTING' } })
        .catch(noop);
    });

    // Then
    expect(
      isInvalidated(queryClient, TODO_NUDGE_QUERY_KEYS.interaction({ nudgeId: NUDGE_ID })),
    ).toBe(true);
  });
});

describe('useSendTodoNudgeMutationOptions', () => {
  it('보내는 동안 상세의 콕도 보낸 상태로 보이고, 실패하면 되돌린다', async () => {
    // Given
    const detailKey = TODO_QUERY_KEYS.detail({ todoId: 1 });
    const httpClient = createHttpClientStub();
    const pending = createPendingResponse(
      fail(createNudgeApiError({ code: ErrorCode.NUDGE_1105, status: 404 })),
    );
    httpClient.post.mockReturnValue(pending.response);
    const queryClient = createTestQueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    queryClient.setQueryData(detailKey, createTodoDetails());
    const { result } = await renderScreenHook(
      () => useMutation(useSendTodoNudgeMutationOptions()),
      { di: createTestDi({ ports: { httpClient, queryClient } }) },
    );
    const getState = () => queryClient.getQueryData(detailKey)?.nudgeAvailability?.state;

    // When
    await act(async () => {
      result.current.mutate({ todoId: 1, receiverId: 'clz7x5p8k0010qz0z8z8z8z8z' });
    });

    // Then
    expect(getState()).toBe('SENT');

    // When
    await act(async () => {
      pending.settle();
    });

    // Then
    await waitFor(() => expect(getState()).toBe('AVAILABLE'));
  });
});

describe('useSendRemindNudgeMutationOptions', () => {
  const FIRST_ID = 'clz7x5p8k0005qz0z8z8z8z8z';
  const SECOND_ID = 'clz7x5p8k0007qz0z8z8z8z8z';

  async function renderRemindNudge() {
    const httpClient = createHttpClientStub();
    const queryClient = createTestQueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    httpClient.get.mockResolvedValue(
      ok(
        createFriendsListDto({
          friends: [createFriendDto({ id: FIRST_ID }), createFriendDto({ id: SECOND_ID })],
        }),
      ),
    );
    const { result } = await renderScreenHook(
      () => ({
        friends: useInfiniteQuery(useGetFriendsInfiniteQueryOptions()).data?.items ?? [],
        sendRemindNudge: useMutation(useSendRemindNudgeMutationOptions()),
      }),
      { di: createTestDi({ ports: { httpClient, queryClient } }) },
    );
    await waitFor(() => expect(result.current.friends).toHaveLength(2));

    return { result, httpClient };
  }

  function getStates(friends: readonly FriendUser[]) {
    return friends.map((friend) => friend.remindNudgeAvailability.state);
  }

  it('누르면 응답 전에 그 친구만 보낸 상태가 된다', async () => {
    // Given
    const { result, httpClient } = await renderRemindNudge();
    const sent = createPendingResponse(ok(createSendRemindNudgeResponseDto()));
    httpClient.post.mockReturnValue(sent.response);

    // When
    await act(async () => result.current.sendRemindNudge.mutate({ receiverId: FIRST_ID }));

    // Then
    await waitFor(() => expect(getStates(result.current.friends)).toEqual(['SENT', 'AVAILABLE']));
  });

  it('거절되면 그 친구만 되돌리고 함께 보낸 친구는 그대로 두며, 마지막 콕이 끝난 뒤 목록을 한 번 다시 받는다', async () => {
    // Given
    const { result, httpClient } = await renderRemindNudge();
    const rejected = createPendingResponse(
      fail(createNudgeApiError({ code: ErrorCode.NUDGE_1107 })),
    );
    const sent = createPendingResponse(ok(createSendRemindNudgeResponseDto()));
    httpClient.post.mockReturnValueOnce(rejected.response).mockReturnValueOnce(sent.response);
    await act(async () => result.current.sendRemindNudge.mutate({ receiverId: FIRST_ID }));
    await act(async () => result.current.sendRemindNudge.mutate({ receiverId: SECOND_ID }));
    httpClient.get.mockReturnValue(createPendingResponse(ok(createFriendsListDto())).response);

    // When
    await act(async () => rejected.settle());
    await waitFor(() => expect(getStates(result.current.friends)).toEqual(['AVAILABLE', 'SENT']));
    const requestsAfterReject = httpClient.get.mock.calls.length;
    await act(async () => sent.settle());

    // Then
    expect(requestsAfterReject).toBe(1);
    expect(httpClient.get).toHaveBeenCalledTimes(2);
  });
});
