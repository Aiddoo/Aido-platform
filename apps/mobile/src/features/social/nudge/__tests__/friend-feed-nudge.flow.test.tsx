import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { createPushOnboardingGuardStore } from '@src/features/notification/stores/push-onboarding-guard.store';
import { FeedScreenInStack } from '@src/features/planning/todo/__tests__/feed-screen-in-stack';
import {
  createFriendTodoDto,
  createFriendTodoListResponseDto,
} from '@src/features/planning/todo/__tests__/todo.fixtures';
import {
  countGetRequests,
  createTodoServer,
  TODAY,
  TODAY_NOON,
} from '@src/features/planning/todo/__tests__/todo.test-utils';
import {
  createFriendDto,
  createFriendsListDto,
} from '@src/features/social/friend/__tests__/friend.fixtures';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import {
  createAnalyticsStub,
  createPendingResponse,
  createRouteParamsFake,
  createTestDi,
  stubWindowDimensions,
  getTrackedEvents,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createNudgeApiError, createSendNudgeResponseDto } from './todo-nudge.fixtures';

const FRIEND_ID = 'clz7x5p8k0005qz0z8z8z8z8z';
const FRIEND_NAME = '홍길동';
const FRIEND_TODO_ID = 31;
const FRIEND_TODOS_PATH = `v1/todos/friends/${FRIEND_ID}`;
/** 시트가 떠 있는 동안 뒤 화면은 스크린리더에서 가려진다 */
const HIDDEN_BEHIND_SHEET = { includeHiddenElements: true };
const TODO_NUDGE_PLACEHOLDER = '(선택) 네 속도로 해도 괜찮아!';

type FriendDto = ReturnType<typeof createFriendDto>;

function createFriendServer({
  friendTodos,
  remindNudgeAvailability = { state: 'AVAILABLE', availableAt: null },
}: {
  friendTodos: ReturnType<typeof createFriendTodoDto>[];
  remindNudgeAvailability?: FriendDto['remindNudgeAvailability'];
}) {
  return createTodoServer({
    get: {
      'v1/follows/friends': ok(
        createFriendsListDto({
          friends: [createFriendDto({ id: FRIEND_ID, name: FRIEND_NAME, remindNudgeAvailability })],
        }),
      ),
      [FRIEND_TODOS_PATH]: ok(createFriendTodoListResponseDto({ items: friendTodos })),
      [`v1/daily-completions/friends/${FRIEND_ID}`]: ok({
        completions: [],
        totalCompleteDays: 0,
        dateRange: { startDate: '2026-11-01', endDate: '2026-12-05' },
      }),
    },
  });
}

async function renderFriendFeed(httpClient: ReturnType<typeof createFriendServer>) {
  stubWindowDimensions(390);
  createRouteParamsFake({ friendId: FRIEND_ID });
  const analytics = createAnalyticsStub();
  const pushOnboardingGuardStore = createPushOnboardingGuardStore();
  pushOnboardingGuardStore.markRendered('closed');
  await renderScreen(<FeedScreenInStack />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({
      ports: { httpClient, analytics },
      seeds: {
        authSessionStore: createAuthSessionStoreStub('authenticated'),
        pushOnboardingGuardStore,
      },
    }),
  });

  return { analytics };
}

describe('친구 피드의 콕', () => {
  setupFakeTimersPerTest({ now: TODAY_NOON });

  it('친구의 오늘 할 일에 콕을 누르면 시트에서 그 할 일로 메시지를 보내고 시트를 닫는다', async () => {
    // Given
    const httpClient = createFriendServer({
      friendTodos: [
        createFriendTodoDto({ id: FRIEND_TODO_ID, title: '친구 독서', startDate: TODAY }),
      ],
    });
    httpClient.post.mockResolvedValue(ok(createSendNudgeResponseDto()));
    const { analytics } = await renderFriendFeed(httpClient);
    await fireEvent.press(await screen.findByLabelText('친구 독서, 콕 찌르기'));
    await fireEvent.changeText(
      await screen.findByPlaceholderText(TODO_NUDGE_PLACEHOLDER),
      ' 힘내! ',
    );

    // When
    await fireEvent.press(screen.getByRole('button', { name: '응원 보내기' }));

    // Then
    await waitFor(() => expect(screen.queryByPlaceholderText(TODO_NUDGE_PLACEHOLDER)).toBeNull());
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(httpClient.post).toHaveBeenCalledWith('v1/nudges', {
      receiverId: FRIEND_ID,
      todoId: FRIEND_TODO_ID,
      message: '힘내!',
    });
    expect(getTrackedEvents(analytics, 'nudge_sent')).toHaveLength(1);
  });

  it('보낸 콕은 응답 전에 체크로 바뀌고, 거절되면 되돌린 뒤 까닭을 알리고 그 목록을 한 번 다시 받는다', async () => {
    // Given
    const httpClient = createFriendServer({
      friendTodos: [
        createFriendTodoDto({ id: FRIEND_TODO_ID, title: '친구 독서', startDate: TODAY }),
        createFriendTodoDto({ id: FRIEND_TODO_ID + 1, title: '친구 산책', startDate: TODAY }),
      ],
    });
    const rejected = createPendingResponse(
      fail(
        createNudgeApiError({
          code: ErrorCode.NUDGE_1106,
          message: '끝낸 할 일이에요',
          status: 400,
        }),
      ),
    );
    httpClient.post.mockReturnValue(rejected.response);
    await renderFriendFeed(httpClient);
    await fireEvent.press(await screen.findByLabelText('친구 독서, 콕 찌르기'));
    await screen.findByPlaceholderText(TODO_NUDGE_PLACEHOLDER);

    // When
    await fireEvent.press(screen.getByRole('button', { name: '응원 보내기' }));

    // Then
    expect(
      await screen.findByLabelText('친구 독서, 이미 콕 찔렀어요', HIDDEN_BEHIND_SHEET),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('친구 산책, 콕 찌르기', HIDDEN_BEHIND_SHEET)).toBeOnTheScreen();

    // When
    await act(async () => rejected.settle());

    // Then
    expect(await screen.findByText('끝낸 할 일이에요')).toBeOnTheScreen();
    expect(
      await screen.findByLabelText('친구 독서, 콕 찌르기', HIDDEN_BEHIND_SHEET),
    ).toBeOnTheScreen();
    expect(countGetRequests(httpClient)[FRIEND_TODOS_PATH]).toBe(2);
  });

  it('오늘 할 일이 없는 친구에게 독촉 콕을 누르면 그 친구의 독촉 시트를 연다', async () => {
    // Given
    const httpClient = createFriendServer({ friendTodos: [] });
    await renderFriendFeed(httpClient);
    const button = await screen.findByRole('button', { name: '콕 찌르기' });
    await waitFor(() => expect(button).toBeEnabled());

    // When
    await fireEvent.press(button);

    // Then
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/users/[userId]/nudge',
      params: { userId: FRIEND_ID, name: FRIEND_NAME },
    });
  });

  it('이미 독촉한 친구의 콕을 누르면 시트를 열지 않고 언제 다시 보낼 수 있는지 알린다', async () => {
    // Given
    const httpClient = createFriendServer({
      friendTodos: [],
      remindNudgeAvailability: {
        state: 'SENT',
        availableAt: new Date(TODAY_NOON.getTime() + 30 * MINUTE_MS).toISOString(),
      },
    });
    await renderFriendFeed(httpClient);
    const button = await screen.findByRole('button', { name: '이미 콕 찔렀어요' });

    // When
    await fireEvent.press(button);

    // Then
    expect(await screen.findAllByText(/부터 다시 콕 찌를 수 있어요$/u)).not.toHaveLength(0);
    expect(router.push).not.toHaveBeenCalled();
  });
});
