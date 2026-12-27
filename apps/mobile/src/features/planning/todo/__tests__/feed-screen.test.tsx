import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import { createEventChannel } from '@src/core/events/event-channel';
import { RELEASE_2_0_0 } from '@src/features/app-config/whats-new/constants/releases.constants';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { createCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import type { CoachmarkKind } from '@src/features/device/coachmark/domains/coachmark.model';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { createConsentDto } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { createMemoDto, createMemoListDto } from '@src/features/notes/memo/__tests__/memo.fixtures';
import { createPushPermissionResponse } from '@src/features/notification/__tests__/notification.fixtures';
import {
  createPushOnboardingGuardStore,
  type PushOnboardingGuardState,
} from '@src/features/notification/stores/push-onboarding-guard.store';
import { createTodoCategoryListDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { todoImportFeedEntryStoredValue } from '@src/features/planning/todo-import/schemas/todo-import-feed-entry-storage.schema';
import {
  createAcceptFriendRequestDto,
  createFriendsListDto,
  createReceivedRequestsDto,
} from '@src/features/social/friend/__tests__/friend.fixtures';
import { invalidateAfterBlockChange } from '@src/features/social/moderation/queries/moderation-cache';
import { DAY_MS, MINUTE_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { ServerError } from '@src/shared/errors/infra-error';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { Button } from '@src/shared/ui';
import {
  createAnalyticsStub,
  createApiError,
  createHttpClientStub,
  createJsonFetcherStub,
  createMemoryObservableSyncStorage,
  createPendingResponse,
  createPushNotificationGatewayStub,
  createRouteParamsFake,
  createSpeechRecognizerStub,
  createTestDi,
  createTestQueryClient,
  createTodoImportSourceStub,
  silenceConsole,
  stubWindowDimensions,
  getTrackedEvents,
  setupIdleCallbackPerTest,
  setupViewMeasurePerTest,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { pressTwiceInSameFrame } from '@src/testing/press';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { useMutation } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { noop, range } from 'es-toolkit';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  type MeasureLayoutOnSuccessCallback,
  ScrollView,
  View,
} from 'react-native';
import { z } from 'zod';

import { TODO_HIGHLIGHT_DURATION_MS } from '../constants/todo.constants';
import { settleTodoBatchWrite } from '../queries/todo-cache';
import { useCreateTodoMutationOptions } from '../queries/todo.mutations';
import type { TodoResponse } from '../schemas/todo-response.schema';
import { createCategoryCompletion, createDailyCompletion } from './daily-completion.fixtures';
import { FeedScreenInStack } from './feed-screen-in-stack';
import {
  createDailyCompletionsDto,
  createFriendTodoDto,
  createFriendTodoListResponseDto,
  createTodoDto,
  createTodoFormValues,
  PLAIN_TODO_CREATION,
  createTodoItemResponseDto,
  createTodoListResponseDto,
} from './todo.fixtures';
import {
  countGetRequests,
  createTodoServer,
  createTodoSummaryDto,
  getShownTexts,
  MEETING,
  TODAY,
  TODAY_NOON,
  WORKOUT,
} from './todo.test-utils';

const PHONE_WIDTH = 390;
const FOLD_WIDTH = 900;
const TOMORROW = createDateKey('2026-11-12');
const NEXT_SUNDAY = createDateKey('2026-11-15');
const FRIEND_ID = 'clz7x5p8k0005qz0z8z8z8z8z';
const FORMER_FRIEND_ID = 'clz7x5p8k0009qz0z8z8z8z8z';
const FRIEND_TODOS_PATH = `v1/todos/friends/${FRIEND_ID}`;
const FRIEND_COMPLETIONS_PATH = `v1/daily-completions/friends/${FRIEND_ID}`;
const LOAD_ERROR = '할 일을 불러오지 못했어요';
/** 말풍선은 포커스 뒤 450ms를 기다렸다가 연다 */
const POPOVER_WAIT = { timeout: 2_000 };
const ME_ID = createCurrentUserDto().userId;
/** 오늘에서 반복 회차를 미리 만드는 기간(약 3개월)을 넘긴 날 */
const BEYOND_REPEAT_HORIZON = createDateKey('2027-06-02');
const CAMPAIGN_CONFIG = {
  enabled: true,
  campaignId: RELEASE_2_0_0.campaignId,
  minAppVersion: '1.15.0',
  launchedAt: '2026-11-01T00:00:00.000Z',
  autoOpen: true,
};
const SIGNED_UP_TODAY = TODAY_NOON.toISOString();
const NO_TODO_OVERVIEW = { hasTodo: false, hasCompletedTodo: false, hasActiveRepeat: false };
const ACTIVE_REPEAT_OVERVIEW = { hasTodo: true, hasCompletedTodo: true, hasActiveRepeat: true };

const FRIEND_SERVER = {
  'v1/follows/friends': ok(createFriendsListDto()),
  [FRIEND_TODOS_PATH]: ok(
    createFriendTodoListResponseDto({
      items: [
        createFriendTodoDto({ id: 31, title: '친구 독서', startDate: TODAY }),
        createFriendTodoDto({
          id: 32,
          title: '친구 산책',
          startDate: TODAY,
          completed: true,
          nudgeAvailability: { state: 'UNAVAILABLE', availableAt: null },
        }),
      ],
    }),
  ),
  [FRIEND_COMPLETIONS_PATH]: ok({
    completions: [],
    totalCompleteDays: 0,
    dateRange: { startDate: '2026-11-01', endDate: '2026-12-05' },
  }),
};

/** 할 일 둘이 있는 하루의 달력 응답 */
function createDayCompletions(date: DateKey, completedTodos: number) {
  return ok(
    createDailyCompletionsDto({
      completions: [
        {
          ...createDailyCompletion({
            date,
            categoryBreakdown: [createCategoryCompletion({ totalTodos: 2, completedTodos })],
          }),
          categoryColors: [WORKOUT.category.color],
        },
      ],
      dateRange: { startDate: '2026-11-01', endDate: '2026-12-05' },
    }),
  );
}

type TestPorts = NonNullable<NonNullable<Parameters<typeof createTestDi>[0]>['ports']>;

interface RenderFeedOptions {
  params?: Record<string, string>;
  width?: number;
  server?: Parameters<typeof createTodoServer>[0];
  ports?: TestPorts;
  /** 앱 화면 묶음이 정한 알림 화면 차례. 정해지기 전(`pending`)에는 자동 안내가 기다린다 */
  guard?: PushOnboardingGuardState;
}

async function renderFeed({
  params = {},
  width = PHONE_WIDTH,
  server,
  ports,
  guard = 'pending',
}: RenderFeedOptions = {}) {
  stubWindowDimensions(width);
  createRouteParamsFake(params);
  const httpClient = createTodoServer({ todosByDate: { [TODAY]: [WORKOUT, MEETING] }, ...server });
  // 앱의 기본 신선 시간. 0이면 늦게 켜지는 같은 키의 조회가 앱에는 없는 요청을 한 번 더 보낸다
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
  });
  const pushOnboardingGuardStore = createPushOnboardingGuardStore();
  pushOnboardingGuardStore.markRendered(guard);
  const rendered = await renderScreen(<FeedScreenInStack />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({
      ports: { httpClient, queryClient, ...ports },
      seeds: {
        authSessionStore: createAuthSessionStoreStub('authenticated'),
        pushOnboardingGuardStore,
      },
    }),
  });

  return { httpClient, pushOnboardingGuardStore, ...rendered };
}

function getTodoRequestDates(httpClient: Awaited<ReturnType<typeof renderFeed>>['httpClient']) {
  return httpClient.get.mock.calls
    .filter(([path]) => path === 'v1/todos')
    .map(([, config]) => config?.params?.startDate);
}

function getFeedScroll() {
  const [feedScroll] = screen.container.queryAll(({ props }) => props.refreshControl != null);
  if (feedScroll == null) {
    throw new Error('피드 스크롤이 없습니다');
  }
  return feedScroll;
}

describe('FeedScreen', () => {
  setupFakeTimersPerTest({ now: TODAY_NOON });

  describe('오늘의 할 일', () => {
    it('카테고리 순서대로 묶어 보이고 할 일이 없는 카테고리에도 추가 줄을 둔다', async () => {
      // Given
      const categories = createTodoCategoryListDto();
      const [firstCategory] = categories.items;
      if (firstCategory == null) {
        throw new Error('카테고리 fixture가 비어 있습니다');
      }

      // When
      await renderFeed({
        server: {
          todosByDate: { [TODAY]: [MEETING, WORKOUT] },
          get: {
            'v1/todo-categories': ok({
              items: [
                ...categories.items,
                { ...firstCategory, id: 3, name: '취미', sortOrder: 2, todoCount: 0 },
              ],
            }),
          },
        },
      });
      await screen.findByText('운동');

      // Then
      const texts = getShownTexts();
      expect(
        texts.filter((text) => ['기본', '운동', '업무', '회의', '취미'].includes(text)),
      ).toEqual(['기본', '운동', '업무', '회의', '취미']);
      expect(screen.getByTestId('todo-add-3')).toBeOnTheScreen();
    });

    it('카테고리의 추가 줄을 누르면 보고 있는 날짜와 그 카테고리로 추가 시트를 연다', async () => {
      // Given
      await renderFeed({ params: { date: TOMORROW } });
      const addToWork = await screen.findByTestId('todo-add-2');

      // When
      await fireEvent.press(addToWork);

      // Then
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/new',
        params: { date: TOMORROW, categoryId: 2 },
      });
    });

    it('알림이 닿지 않으면 끝나지 않은 할 일의 시간에만 알림 꺼짐을 알린다', async () => {
      // Given
      const pushNotification = createPushNotificationGatewayStub();
      pushNotification.getPermission.mockResolvedValue(
        createPushPermissionResponse({ status: 'denied', canAskAgain: false }),
      );

      // When
      await renderFeed({
        ports: { pushNotification },
        server: { todosByDate: { [TODAY]: [WORKOUT, { ...MEETING, completed: true }] } },
      });
      await screen.findByText('운동');

      // Then
      await waitFor(() => expect(screen.getAllByLabelText(/알림 꺼짐/)).toHaveLength(1));
    });

    it('알림이 켜져 있으면 시간 옆에 알림 꺼짐을 알리지 않는다', async () => {
      // When
      await renderFeed();
      await screen.findByText('운동');
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByLabelText(/알림 꺼짐/)).toBeNull();
    });

    it('처음 열 때 조회마다 요청을 한 번씩만 보낸다', async () => {
      // When
      const { httpClient } = await renderFeed();
      await screen.findByText('운동');
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      await waitFor(() =>
        expect(countGetRequests(httpClient)).toEqual({
          'v1/auth/me': 1,
          'v1/auth/preference': 1,
          'v1/entitlements': 1,
          'v1/notifications/inbox/unread-count': 1,
          'v1/invites/availability': 1,
          'v1/follows/friends': 1,
          'v1/follows/requests/received': 1,
          'v1/memos': 1,
          'v1/todo-categories': 1,
          'v1/todos': 1,
          'v1/todos/summary': 1,
          // 보고 있는 주를 덮는 달. 옆 주는 달이 다를 때만 더 받는다
          'v1/daily-completions': 1,
          'v2/weather': 1,
        }),
      );
      expect(getTodoRequestDates(httpClient)).toEqual([TODAY]);
    });
  });

  describe('머리의 남은 할 일', () => {
    it('끝내면 응답 전에 남은 수가 줄고, 다 끝내면 수 대신 다 했다고 말한다', async () => {
      // Given
      const { httpClient } = await renderFeed({
        server: { get: { 'v1/daily-completions': createDayCompletions(TODAY, 0) } },
      });
      httpClient.patch.mockReturnValue(createPendingResponse(ok(null)).response);
      expect(await screen.findByRole('header', { name: '남은 할 일 2개' })).toBeOnTheScreen();

      // When
      await fireEvent.press(await screen.findByTestId('todo-checkbox-1'));

      // Then
      expect(await screen.findByRole('header', { name: '남은 할 일 1개' })).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-2'));

      // Then
      expect(await screen.findByRole('header', { name: '오늘 다 했어요' })).toBeOnTheScreen();
    });

    it('받지 못하면 틀린 수를 말하지 않고 목록은 그대로 보인다', async () => {
      // Given
      silenceConsole('error');

      // When
      await renderFeed({
        server: { get: { 'v1/daily-completions': fail(createApiError(ErrorCode.SYS_0001)) } },
      });

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
      expect(screen.queryByText(/남은 할 일|다 했어요|비어 있어요/)).toBeNull();
    });

    it('친구의 피드에서는 내 남은 할 일을 보이지 않는다', async () => {
      // When
      await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          get: { ...FRIEND_SERVER, 'v1/daily-completions': createDayCompletions(TODAY, 0) },
        },
      });

      // Then
      expect(await screen.findByText('친구 독서')).toBeOnTheScreen();
      expect(screen.queryByRole('header', { name: /남은 할 일/ })).toBeNull();
    });

    it('친구의 피드에서는 그 친구의 이름과 그날 남은 수를 말한다', async () => {
      // When
      await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          get: { ...FRIEND_SERVER, [FRIEND_COMPLETIONS_PATH]: createDayCompletions(TODAY, 1) },
        },
      });

      // Then
      expect(
        await screen.findByRole('header', { name: '홍길동님, 남은 할 일 1개' }),
      ).toBeOnTheScreen();
    });
  });

  describe('날짜', () => {
    it('달력에서 다른 날을 고르면 그 날의 목록을 받아 보인다', async () => {
      // Given
      const { httpClient } = await renderFeed({
        server: {
          todosByDate: {
            [TODAY]: [WORKOUT],
            [TOMORROW]: [createTodoDto({ id: 9, title: '내일 장보기', startDate: TOMORROW })],
          },
        },
      });
      await screen.findByText('운동');

      // When
      await fireEvent.press(screen.getByLabelText('2026년 11월 12일'));

      // Then
      expect(await screen.findByText('내일 장보기')).toBeOnTheScreen();
      expect(screen.queryByText('운동')).toBeNull();
      expect(httpClient.get).toHaveBeenCalledWith(
        'v1/todos',
        expect.objectContaining({
          params: expect.objectContaining({ startDate: TOMORROW, endDate: TOMORROW }),
        }),
      );
    });

    it('다음 주로 넘기면 그 주 일요일의 목록을 받는다', async () => {
      // Given
      const { httpClient } = await renderFeed();
      await screen.findByText('운동');

      // When
      await fireEvent.press(screen.getByLabelText('다음 주'));

      // Then
      await waitFor(() => expect(getTodoRequestDates(httpClient)).toEqual([TODAY, NEXT_SUNDAY]));
    });

    it('월 보기로 바꾸면 그 달의 다른 주 날짜를 고를 수 있다', async () => {
      // Given
      const { httpClient } = await renderFeed();
      await screen.findByText('운동');
      const [, monthTab] = screen.getAllByRole('tab');
      if (monthTab == null) {
        throw new Error('월 보기 탭이 없습니다');
      }

      // When
      await fireEvent.press(monthTab);
      await fireEvent.press(await screen.findByLabelText('2026년 11월 25일'));

      // Then
      await waitFor(() => expect(getTodoRequestDates(httpClient)).toEqual([TODAY, '2026-11-25']));
      expect(screen.getByLabelText('다음 달')).toBeOnTheScreen();
    });

    it('오늘이 아닌 날을 보다가 오늘을 누르면 오늘 목록으로 돌아온다', async () => {
      // Given
      await renderFeed({ params: { date: TOMORROW } });
      await screen.findByTestId('todo-add-1');

      // When
      await fireEvent.press(screen.getByText('오늘'));

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
    });
  });

  describe('어제 남은 할 일', () => {
    const YESTERDAY = createDateKey('2026-11-10');
    const LAUNDRY = createTodoDto({
      id: 21,
      title: '빨래',
      startDate: YESTERDAY,
      scheduledTime: null,
    });
    const LETTER = createTodoDto({
      id: 22,
      title: '편지',
      startDate: YESTERDAY,
      scheduledTime: null,
    });
    const MOVE_LABEL = '오늘로 가져오기';

    /** 어제 할 일 둘이 남은 서버. 목록을 고쳐 쓰면 다음 조회부터 바뀐 값을 준다 */
    function createYesterdayServer() {
      const todosByDate: Record<string, ReturnType<typeof createTodoDto>[]> = {
        [YESTERDAY]: [LAUNDRY, LETTER],
        [TODAY]: [WORKOUT],
      };
      let completions = createPendingResponse(createDayCompletions(YESTERDAY, 0));
      return {
        todosByDate,
        settleCompletions: () => completions.settle(),
        /** 다음 달력 조회부터 다시 답을 붙잡아 둔다 */
        holdCompletions: () => {
          completions = createPendingResponse(createDayCompletions(YESTERDAY, 0));
        },
        get: { 'v1/daily-completions': () => completions.response },
      };
    }

    /** 지난번에 받은 어제 목록이 캐시에 있는 채로 연 피드. 캐시가 비면 할 일보다 늦게 알아 권하지 않는다 */
    async function renderFeedWithCard(options: RenderFeedOptions) {
      const { httpClient, di, unmount } = await renderFeed(options);
      await waitFor(() => expect(getTodoRequestDates(httpClient)).toContain(YESTERDAY));
      await act(() => jest.advanceTimersByTimeAsync(0));
      await unmount();
      const reopened = await renderScreen(<FeedScreenInStack />, {
        withLocalDate: true,
        withOverlay: true,
        di,
      });

      return { httpClient, di, unmount: reopened.unmount };
    }

    function toSchedule(todoId: number, startDate: string) {
      return { todoId, startDate, endDate: null, scheduledTime: null };
    }

    it('가져오기를 같은 프레임에 두 번 눌러도 요청 한 번으로 오늘에 옮기고, 되돌리기 한 번으로 어제에 돌려놓는다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const server = createYesterdayServer();
      server.settleCompletions();
      const { httpClient } = await renderFeedWithCard({ ports: { analytics }, server });
      httpClient.patch.mockResolvedValue(ok({ movedTodoIds: [21, 22], skipped: [] }));
      expect(await screen.findByText('어제 남은 할 일 2개')).toBeOnTheScreen();
      expect(screen.queryByTestId('todo-row-21')).toBeNull();

      // When
      server.todosByDate[YESTERDAY] = [];
      server.todosByDate[TODAY] = [
        { ...LAUNDRY, startDate: TODAY },
        { ...LETTER, startDate: TODAY },
        WORKOUT,
      ];
      await pressTwiceInSameFrame(screen.getByRole('button', { name: MOVE_LABEL }));

      // Then
      expect(await screen.findByText('2개를 오늘로 옮겼어요')).toBeOnTheScreen();
      expect(await screen.findByTestId('todo-row-21')).toBeOnTheScreen();
      expect(screen.getByTestId('todo-row-22')).toBeOnTheScreen();
      await waitFor(() => expect(screen.queryByTestId('todo-carry-over')).toBeNull());
      expect(httpClient.patch).toHaveBeenCalledTimes(1);
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/schedules', {
        items: [toSchedule(21, TODAY), toSchedule(22, TODAY)],
      });
      expect(getTrackedEvents(analytics, 'todo_carry_over_completed')).toEqual([{ todo_count: 2 }]);

      // When
      server.todosByDate[YESTERDAY] = [LAUNDRY, LETTER];
      server.todosByDate[TODAY] = [WORKOUT];
      await fireEvent.press(screen.getByRole('button', { name: '되돌리기' }));

      // Then
      await waitFor(() => expect(screen.queryByTestId('todo-row-21')).toBeNull());
      expect(httpClient.patch).toHaveBeenCalledTimes(2);
      expect(httpClient.patch).toHaveBeenLastCalledWith('v1/todos/schedules', {
        items: [toSchedule(21, YESTERDAY), toSchedule(22, YESTERDAY)],
      });
      await waitFor(() =>
        expect(getTrackedEvents(analytics, 'todo_undo_completed')).toEqual([
          { kind: 'reschedule', todo_count: 2 },
        ]),
      );
    });

    it('그사이 지운 할 일이 있으면 옮긴 수만 말하고 옮기지 못한 할 일은 카드에 남긴다', async () => {
      // Given
      const server = createYesterdayServer();
      server.settleCompletions();
      const { httpClient } = await renderFeedWithCard({ server });
      httpClient.patch.mockResolvedValue(
        ok({ movedTodoIds: [21], skipped: [{ todoId: 22, code: ErrorCode.TODO_0801 }] }),
      );
      const move = await screen.findByRole('button', { name: MOVE_LABEL });

      // When
      server.todosByDate[YESTERDAY] = [LETTER];
      server.todosByDate[TODAY] = [{ ...LAUNDRY, startDate: TODAY }, WORKOUT];
      await fireEvent.press(move);

      // Then
      expect(await screen.findByText('1개를 오늘로 옮겼어요')).toBeOnTheScreen();
      expect(await screen.findByText('어제 남은 할 일 1개')).toBeOnTheScreen();
    });

    it('옮기지 못하면 이유를 알리고 카드를 그대로 둔다', async () => {
      // Given
      silenceConsole('error');
      const server = createYesterdayServer();
      server.settleCompletions();
      const { httpClient } = await renderFeedWithCard({ server });
      httpClient.patch.mockResolvedValue(
        fail(createApiError(ErrorCode.SYS_0001, { message: '잠시 뒤 다시 시도해주세요' })),
      );
      const move = await screen.findByRole('button', { name: MOVE_LABEL });

      // When
      await fireEvent.press(move);

      // Then
      expect(await screen.findByText('잠시 뒤 다시 시도해주세요')).toBeOnTheScreen();
      expect(screen.getByText('어제 남은 할 일 2개')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: MOVE_LABEL })).toBeEnabled();
      expect(screen.queryByTestId('todo-row-21')).toBeNull();
    });

    it('닫으면 아무것도 옮기지 않고, 피드를 다시 열어도 그날은 뜨지 않는다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const server = createYesterdayServer();
      server.settleCompletions();
      const { httpClient, di, unmount } = await renderFeedWithCard({
        ports: { analytics },
        server,
      });
      const close = await screen.findByRole('button', { name: '그대로 두기' });

      // When
      await fireEvent.press(close);
      await waitFor(() => expect(screen.queryByTestId('todo-carry-over')).toBeNull());
      await unmount();
      await renderScreen(<FeedScreenInStack />, { withLocalDate: true, withOverlay: true, di });
      await screen.findByText('운동');

      // Then
      expect(screen.queryByTestId('todo-carry-over')).toBeNull();
      expect(httpClient.patch).not.toHaveBeenCalled();
      expect(getTrackedEvents(analytics, 'todo_carry_over_dismissed')).toHaveLength(1);
    });

    it('오늘이 아닌 날을 볼 때는 권하지 않고 어제 목록도 받지 않는다', async () => {
      // Given
      const server = createYesterdayServer();
      server.settleCompletions();

      // When
      const { httpClient } = await renderFeed({ params: { date: TOMORROW }, server });
      await screen.findByTestId('todo-add-1');
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByTestId('todo-carry-over')).toBeNull();
      expect(getTodoRequestDates(httpClient)).not.toContain(YESTERDAY);
    });

    it('할 일보다 늦게 알면 줄을 밀지 않고, 새로고침할 때 권한다', async () => {
      // Given
      const server = createYesterdayServer();
      const { httpClient } = await renderFeed({ server });
      await screen.findByText('운동');

      // When
      await act(async () => server.settleCompletions());
      await waitFor(() => expect(getTodoRequestDates(httpClient)).toContain(YESTERDAY));
      await act(() => jest.advanceTimersByTimeAsync(0));

      // Then
      expect(screen.queryByTestId('todo-carry-over')).toBeNull();

      // When
      server.holdCompletions();
      await act(async () => {
        getFeedScroll().props.refreshControl.props.onRefresh();
      });

      // Then
      expect(await screen.findByText('어제 남은 할 일 2개')).toBeOnTheScreen();
      await act(async () => server.settleCompletions());
    });
  });

  describe('완료', () => {
    it('할 일을 체크하면 응답 전에 완료로 보이고 완료 요청을 보낸다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const { httpClient } = await renderFeed({ ports: { analytics } });
      const pending = createPendingResponse(
        ok({ message: '완료', todo: { ...WORKOUT, completed: true } }),
      );
      httpClient.patch.mockReturnValue(pending.response);
      const checkbox = await screen.findByTestId('todo-checkbox-1');

      // When
      await fireEvent.press(checkbox);

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).toBeChecked());
      expect(httpClient.patch).toHaveBeenCalledTimes(1);
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/complete', { completed: true });
      expect(screen.getByTestId('todo-checkbox-2')).not.toBeChecked();

      // When
      await act(async () => pending.settle());

      // Then
      await waitFor(() =>
        expect(analytics.trackEvent).toHaveBeenCalledWith('todo_completed', {
          todo_id: 1,
          is_completed: true,
        }),
      );
      expect(screen.getByTestId('todo-checkbox-1')).toBeChecked();
    });

    it('완료 요청이 실패하면 체크를 되돌린다', async () => {
      // Given
      silenceConsole('error');
      const { httpClient } = await renderFeed();
      httpClient.patch.mockResolvedValue(
        fail(createApiError(ErrorCode.TODO_0801, { message: '할일을 찾을 수 없어요' })),
      );
      const checkbox = await screen.findByTestId('todo-checkbox-1');

      // When
      await fireEvent.press(checkbox);

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).not.toBeChecked());
      await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).toBeEnabled());
    });

    it('끝낸 할 일을 다시 누르면 완료 취소 요청을 보낸다', async () => {
      // Given
      const done = { ...WORKOUT, completed: true };
      const { httpClient } = await renderFeed({
        server: { todosByDate: { [TODAY]: [done, MEETING] } },
      });
      httpClient.patch.mockResolvedValue(ok({ message: '취소', todo: WORKOUT }));
      const checkbox = await screen.findByTestId('todo-checkbox-1');
      expect(checkbox).toBeChecked();

      // When
      await fireEvent.press(checkbox);

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).not.toBeChecked());
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/complete', { completed: false });
    });

    it('하위 할 일은 줄의 글을 눌러도 응답 전에 완료로 보이고 그 항목의 완료 요청을 보낸다', async () => {
      // Given
      const item = createTodoItemResponseDto({ id: 5, title: '스트레칭' });
      const parent = { ...WORKOUT, items: [item], itemStats: { total: 1, completed: 0 } };
      const { httpClient } = await renderFeed({
        server: { todosByDate: { [TODAY]: [parent] } },
      });
      const pending = createPendingResponse(
        ok({ message: '완료', todo: { ...parent, items: [{ ...item, completed: true }] } }),
      );
      httpClient.patch.mockReturnValue(pending.response);
      const title = await screen.findByText('스트레칭');

      // When
      await fireEvent.press(title);

      // Then
      await waitFor(() => expect(screen.getByTestId('sub-todo-checkbox-5')).toBeChecked());
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/items/5', { completed: true });

      // When
      await fireEvent.press(screen.getByText('운동'));

      // Then
      expect(await screen.findByText('1/1')).toBeOnTheScreen();
      await act(async () => pending.settle());
    });

    it('마지막 남은 할 일을 끝내면 오늘 다 끝냈다는 초대 안내가 뜬다', async () => {
      // Given
      let isAllDone = false;
      const { httpClient } = await renderFeed({
        server: {
          todosByDate: { [TODAY]: [WORKOUT] },
          get: {
            'v1/invites/availability': ok({ enabled: true }),
            'v1/invites/me': fail(createApiError(ErrorCode.INVITE_2101)),
            'v1/todos/summary': async () =>
              ok(
                createTodoSummaryDto({
                  totalTodos: 1,
                  completedTodos: isAllDone ? 1 : 0,
                  isComplete: isAllDone,
                }),
              ),
          },
        },
      });
      httpClient.patch.mockImplementation(async () => {
        isAllDone = true;
        return ok({ message: '완료', todo: { ...WORKOUT, completed: true } });
      });
      const checkbox = await screen.findByTestId('todo-checkbox-1');
      expect(screen.queryByText('친구와 같이 하면 더 오래 이어가요')).toBeNull();

      // When
      await fireEvent.press(checkbox);

      // Then
      expect(await screen.findByText('친구와 같이 하면 더 오래 이어가요')).toBeOnTheScreen();
    });
  });

  describe('끝낸 할 일', () => {
    const READING = createTodoDto({ id: 3, title: '독서', startDate: TODAY, sortOrder: 1 });
    const WALK = createTodoDto({ id: 4, title: '산책', startDate: TODAY, sortOrder: 2 });
    const SETTLE_WAIT_MS = 1_100;
    /** 체크한 줄을 그린 뒤에야 1.1초를 세기 시작한다 */
    const SETTLED = { timeout: SETTLE_WAIT_MS * 2 };

    /** 체크와 순서를 기억하는 서버. 저장이 끝난 뒤 다시 받은 목록도 화면과 같다 */
    async function renderFeedWithMemory(...initialTodos: TodoResponse[]) {
      let todos = initialTodos;
      const rendered = await renderFeed({
        server: {
          get: { 'v1/todos': async () => ok(createTodoListResponseDto({ items: todos })) },
        },
      });
      const { httpClient } = rendered;
      httpClient.patch.mockImplementation(async (path, body) => {
        const { completed } = z.object({ completed: z.boolean() }).parse(body);
        todos = todos.map((todo) =>
          path === `v1/todos/${todo.id}/complete` ? { ...todo, completed } : todo,
        );
        return ok({
          message: '저장',
          todo: todos.find(({ id }) => path === `v1/todos/${id}/complete`),
        });
      });
      await screen.findByText('독서');

      return {
        ...rendered,
        setServerTodos: (...next: TodoResponse[]) => {
          todos = next;
        },
      };
    }

    function getShownTitles(): string[] {
      const titles = new Set([WORKOUT, READING, WALK].map(({ title }) => title));
      return getShownTexts().filter((text) => titles.has(text));
    }

    const waitToSettle = () => act(() => jest.advanceTimersByTimeAsync(SETTLE_WAIT_MS));

    // React Native의 Jest mock은 처음부터 mock 함수라 `restoreMocks`가 되돌리지 않는다. 켠 채 두면 뒤에 도는 테스트가 이어받는다
    afterEach(() => {
      jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(false);
    });

    it('체크하면 잠깐 제자리에 있다가 아래로 내려가고, 풀면 원래 자리로 돌아온다', async () => {
      // Given
      await renderFeedWithMemory(WORKOUT, READING, WALK);

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-1'));

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-checkbox-1')).toBeChecked());
      expect(getShownTitles()).toEqual(['운동', '독서', '산책']);

      await waitFor(() => expect(getShownTitles()).toEqual(['독서', '산책', '운동']), SETTLED);

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-1'));

      // Then
      await waitFor(() => expect(getShownTitles()).toEqual(['운동', '독서', '산책']), SETTLED);
      expect(screen.getByTestId('todo-checkbox-1')).not.toBeChecked();
    });

    it('순서를 저장하는 동안 체크한 할 일은 저장이 길어져도 새 자리에 한 번만 보이고, 저장된 뒤에 내려간다', async () => {
      // Given
      const { httpClient, setServerTodos } = await renderFeedWithMemory(WORKOUT, READING, WALK);
      const saving = createPendingResponse(ok({ message: '저장', todo: WORKOUT }));
      httpClient.patch.mockReturnValueOnce(saving.response);
      await fireEvent(screen.getByTestId('todo-row-1'), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveDown' },
      });
      await waitFor(() => expect(getShownTitles()).toEqual(['독서', '운동', '산책']));

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-1'));
      await waitToSettle();
      await waitToSettle();

      // Then
      expect(getShownTitles()).toEqual(['독서', '운동', '산책']);
      expect(screen.getByTestId('todo-checkbox-1')).toBeChecked();

      // When
      setServerTodos(READING, { ...WORKOUT, completed: true }, WALK);
      await act(async () => saving.settle());

      // Then
      await waitFor(() => expect(getShownTitles()).toEqual(['독서', '산책', '운동']), SETTLED);
      expect(screen.getByTestId('todo-checkbox-1')).toBeChecked();
    });

    it('화면을 열 때 셋 이상 끝나 있으면 한 줄로 접고, 누르면 펼치고 다시 접는다', async () => {
      // Given
      const finished = range(3).map((index) =>
        createTodoDto({
          id: 10 + index,
          title: `끝낸 할 일 ${index + 1}`,
          startDate: TODAY,
          completed: true,
        }),
      );
      await renderFeedWithMemory(...finished, READING);
      expect(screen.queryByText('끝낸 할 일 1')).toBeNull();

      // When
      await fireEvent.press(screen.getByText('끝낸 일 3개'));

      // Then
      expect(await screen.findByText('끝낸 할 일 1')).toBeOnTheScreen();
      expect(screen.getByText('끝낸 할 일 3')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByText('접기'));

      // Then
      expect(await screen.findByText('끝낸 일 3개')).toBeOnTheScreen();
    });

    it('스크린리더를 쓰면 읽던 줄이 사라지지 않게 화면을 떠날 때 내려간다', async () => {
      // Given
      jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(true);
      const focusChanged = createEventChannel('test-focus');
      let isFocused = true;
      jest.mocked(useIsFocused).mockImplementation(() =>
        useSyncExternalStore(
          (listener) => focusChanged.subscribe(listener),
          () => isFocused,
        ),
      );
      await renderFeedWithMemory(WORKOUT, READING, WALK);

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-1'));
      await waitToSettle();

      // Then
      expect(getShownTitles()).toEqual(['운동', '독서', '산책']);

      // When
      isFocused = false;
      await act(async () => focusChanged.emit());

      // Then
      expect(getShownTitles()).toEqual(['독서', '산책', '운동']);
    });
  });

  describe('할 일 줄의 동작', () => {
    it('⋯를 누르면 보고 있는 날짜와 함께 그 할 일의 동작 시트를 연다', async () => {
      // Given
      await renderFeed();
      const more = await screen.findByTestId('todo-more-2');

      // When
      await fireEvent.press(more);

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]/actions',
        params: { todoId: 2, date: TODAY },
      });
    });

    it('할 일 줄을 누르면 하위 할 일 추가 줄이 펼쳐지고, 누르면 그 할 일의 추가 시트를 연다', async () => {
      // Given
      await renderFeed();
      await fireEvent.press(await screen.findByText('운동'));

      // When
      await fireEvent.press(await screen.findByText('하위 할 일 추가'));

      // Then
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]/sub-todos/new',
        params: { todoId: 1, date: TODAY },
      });
    });

    it('하위 할 일의 ⋯를 누르면 그 항목의 동작 시트를 연다', async () => {
      // Given
      const item = createTodoItemResponseDto({ id: 5, title: '스트레칭' });
      await renderFeed({
        server: {
          todosByDate: {
            [TODAY]: [{ ...WORKOUT, items: [item], itemStats: { total: 1, completed: 0 } }],
          },
        },
      });
      await screen.findByText('스트레칭');
      const [, subTodoMore] = screen.getAllByLabelText('더 보기');
      if (subTodoMore == null) {
        throw new Error('하위 할 일의 더 보기 버튼이 없습니다');
      }

      // When
      await fireEvent.press(subTodoMore);

      // Then
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]/sub-todos/[subTodoId]/actions',
        params: { todoId: 1, subTodoId: 5, date: TODAY },
      });
    });
  });

  describe('스크린리더로 옮기기', () => {
    const READING = createTodoDto({ id: 3, title: '독서', startDate: TODAY, sortOrder: 1 });

    function getActionNames(todoId: number): string[] {
      const { accessibilityActions = [] } = screen.getByTestId(`todo-row-${todoId}`).props;
      return accessibilityActions.map(({ name }: { name: string }) => name);
    }

    it('아래로 옮기면 끌어 놓은 것과 같은 요청을 한 번 보내고 새 자리를 말한다', async () => {
      // Given
      const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
      const { httpClient } = await renderFeed({
        server: { todosByDate: { [TODAY]: [WORKOUT, READING] } },
      });
      httpClient.patch.mockReturnValue(new Promise<never>(noop));
      await screen.findByText('운동');

      // When
      await fireEvent(screen.getByTestId('todo-row-1'), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveDown' },
      });

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/reorder', {
        targetTodoId: 3,
        position: 'after',
      });
      expect(announce).toHaveBeenCalledWith('2번째, 모두 2개', { queue: true });
    });

    it('맨 위 할 일에는 위로 옮기기가, 맨 아래 할 일에는 아래로 옮기기가 없다', async () => {
      // When
      await renderFeed({ server: { todosByDate: { [TODAY]: [WORKOUT, READING] } } });
      await screen.findByText('운동');

      // Then
      expect(getActionNames(1)).not.toContain('moveUp');
      expect(getActionNames(1)).toContain('moveDown');
      expect(getActionNames(3)).toContain('moveUp');
      expect(getActionNames(3)).not.toContain('moveDown');
    });
  });

  describe('할 일이 많은 카테고리', () => {
    const MANY_TODOS = range(26).map((index) =>
      createTodoDto({
        id: index + 1,
        title: `할 일 ${index + 1}`,
        startDate: TODAY,
        sortOrder: index,
      }),
    );

    it('20줄까지 보이고 "더 보기"를 누르면 나머지가 이어 보인다', async () => {
      // Given
      await renderFeed({ server: { todosByDate: { [TODAY]: MANY_TODOS } } });
      await screen.findByText('할 일 20');
      expect(screen.queryByText('할 일 21')).toBeNull();

      // When
      await fireEvent.press(screen.getByText('6개 더 보기'));

      // Then
      expect(await screen.findByText('할 일 21')).toBeOnTheScreen();
      expect(screen.getByText('할 일 26')).toBeOnTheScreen();
      expect(screen.queryByText(/개 더 보기/)).toBeNull();
    });

    it('접힌 곳에 생긴 할 일은 거기까지 펴서 보이고, 빛이 꺼져도 접지 않는다', async () => {
      // Given
      const { di } = await renderFeed({ server: { todosByDate: { [TODAY]: MANY_TODOS } } });
      await screen.findByText('할 일 20');

      // When
      await act(() => di.todoHighlightStore.highlight(24));

      // Then
      expect(screen.getByText('할 일 24')).toBeOnTheScreen();
      expect(screen.getByText('2개 더 보기')).toBeOnTheScreen();

      // When
      await act(() => jest.advanceTimersByTimeAsync(TODO_HIGHLIGHT_DURATION_MS));

      // Then
      expect(screen.getByText('할 일 24')).toBeOnTheScreen();
    });
  });

  describe('방금 만든 할 일', () => {
    setupViewMeasurePerTest();

    afterEach(() => {
      jest.mocked(ScrollView.prototype.getInnerViewRef).mockReset();
      jest.mocked(ScrollView.prototype.scrollTo).mockReset();
      jest.mocked(View.prototype.measureLayout).mockReset();
    });

    async function highlightMeeting(rowTop: number) {
      // RN 테스트 대역은 View와 ScrollView가 같은 measureInWindow를 나눠 써 부른 쪽을 보고 자리를 돌려준다
      jest.spyOn(View.prototype, 'measureInWindow').mockImplementation(function measureInWindow(
        this: unknown,
        callback,
      ) {
        if (typeof callback !== 'function') {
          return;
        }
        if (this instanceof ScrollView) {
          callback(0, 100, PHONE_WIDTH, 600);
        } else {
          callback(16, rowTop, 358, 44);
        }
      });
      jest.mocked(ScrollView.prototype.getInnerViewRef).mockReturnValue(View.prototype);
      jest
        .mocked(View.prototype.measureLayout)
        .mockImplementation((_content: unknown, onSuccess: MeasureLayoutOnSuccessCallback) => {
          onSuccess(16, 1_200, 358, 44);
        });
      const { di } = await renderFeed();
      await screen.findByText('회의');
      await act(() => di.todoHighlightStore.highlight(MEETING.id));

      return jest.mocked(ScrollView.prototype.scrollTo);
    }

    it('화면 밖에 생기면 그 줄이 화면 위쪽 3분의 1에 오게 스크롤한다', async () => {
      // When
      const scrollTo = await highlightMeeting(900);

      // Then
      expect(scrollTo).toHaveBeenCalledWith({ y: 1_000 });
    });

    it('이미 보이는 자리에 생기면 보던 자리를 그대로 둔다', async () => {
      // When
      const scrollTo = await highlightMeeting(300);

      // Then
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });

  describe('검색', () => {
    it('위의 돋보기를 연달아 눌러도 검색 화면을 한 번 연다', async () => {
      // Given
      await renderFeed();

      // When
      await pressTwiceInSameFrame(screen.getByRole('button', { name: '할 일 검색' }));

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith('/search');
    });

    it('친구 피드에는 내 할 일만 찾는 돋보기를 두지 않는다', async () => {
      // Given
      // When
      await renderFeed({ params: { friendId: FRIEND_ID }, server: { get: FRIEND_SERVER } });

      // Then
      expect(await screen.findByText('친구 독서')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: '할 일 검색' })).toBeNull();
    });
  });

  describe('다른 화면이 보낸 할 일 추가 요청', () => {
    it('글로 추가하는 요청을 받으면 기본 카테고리로 추가 시트를 열고 요청을 지운다', async () => {
      // When
      await renderFeed({ params: { action: 'add-todo' } });

      // Then
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/todo/new',
          params: { date: TODAY, categoryId: 1 },
        }),
      );
      expect(router.setParams).toHaveBeenCalledWith({ action: undefined });
    });

    it('말로 추가하는 요청을 받으면 시트 없이 고양이가 바로 듣고 요청을 지운다', async () => {
      // Given
      const speechRecognizer = createSpeechRecognizerStub();

      // When
      await renderFeed({
        params: { action: 'add-voice-todo' },
        ports: { speechRecognizer },
        server: { get: { 'v1/auth/consent': ok(createConsentDto()) } },
      });

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
      expect(router.setParams).toHaveBeenCalledWith({ action: undefined });
      expect(router.push).not.toHaveBeenCalled();
    });

    it('한 해 보기에서 말로 추가하는 요청을 받으면 한 해 보기를 닫고 듣는다', async () => {
      // Given
      const speechRecognizer = createSpeechRecognizerStub();

      // When
      await renderFeed({
        params: { action: 'add-voice-todo', view: 'year' },
        ports: { speechRecognizer },
        server: { get: { 'v1/auth/consent': ok(createConsentDto()) } },
      });

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
      expect(router.setParams).toHaveBeenCalledWith({ view: undefined });
    });
  });

  describe('고양이에게 말하기', () => {
    // 피드와 고양이의 맨 위가 모두 주소를 읽는다. 그 호출 수가 늘지 않으면 둘 다 다시 그려지지 않았다
    function countFeedRenders() {
      return jest.mocked(useLocalSearchParams).mock.calls.length;
    }

    it('말하는 동안 글자가 스무 번 바뀌어도 할 일 화면은 다시 그려지지 않는다', async () => {
      // Given
      const speechRecognizer = createSpeechRecognizerStub();
      const { queryClient } = await renderFeed({
        ports: { speechRecognizer },
        server: { get: { 'v1/auth/consent': ok(createConsentDto()) } },
      });
      await screen.findByText('운동');
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      await fireEvent.press(screen.getByTestId('quick-voice-button'));
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
      const hear = (transcript: string) =>
        act(async () =>
          speechRecognizer.emit({ type: 'result', transcript, isFinal: false, segments: [] }),
        );
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      // 첫 말이 들리면 안내가 들은 글로 바뀌며 한 번 그린다. 그 뒤부터 센다
      await hear('할 일');
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      await act(() => jest.advanceTimersByTimeAsync(0));
      const renderCountBeforeSpeaking = countFeedRenders();

      // When
      for (const count of range(1, 21)) {
        await hear(`할 일 ${'가'.repeat(count)}`);
      }

      // Then
      expect(screen.getByText(`할 일 ${'가'.repeat(20)}`)).toBeOnTheScreen();
      expect(countFeedRenders()).toBe(renderCountBeforeSpeaking);
    });
  });

  describe('친구 피드', () => {
    it('친구 줄에서 친구를 고르면 그 친구의 그날 할 일을 읽기만 하게 보이고 끝나지 않은 오늘 할 일에만 콕을 둔다', async () => {
      // Given
      const { httpClient } = await renderFeed({ server: { get: FRIEND_SERVER } });
      await screen.findByText('운동');

      // When
      await fireEvent.press(await screen.findByTestId(`friend-strip-item-${FRIEND_ID}`));

      // Then
      expect(await screen.findByText('친구 독서')).toBeOnTheScreen();
      expect(screen.queryByText('운동')).toBeNull();
      expect(screen.queryByTestId('todo-more-31')).toBeNull();
      expect(screen.queryByTestId('todo-add-1')).toBeNull();
      for (const checkbox of screen.getAllByRole('checkbox')) {
        expect(checkbox).toBeDisabled();
      }
      expect(screen.getAllByLabelText(/콕 찌르기$/u)).toHaveLength(1);
      expect(screen.getByLabelText('친구 독서, 콕 찌르기')).toBeOnTheScreen();
      expect(httpClient.get).toHaveBeenCalledWith(
        FRIEND_TODOS_PATH,
        expect.objectContaining({
          params: expect.objectContaining({ startDate: TODAY, endDate: TODAY }),
        }),
      );
    });

    it('친구 피드를 처음 열 때 친구의 할 일과 달력을 한 번씩만 받는다', async () => {
      // When
      const { httpClient } = await renderFeed({
        params: { friendId: FRIEND_ID },
        server: { get: FRIEND_SERVER },
      });
      await screen.findByText('친구 독서');

      // Then
      await waitFor(() =>
        expect(countGetRequests(httpClient)).toEqual({
          'v1/auth/me': 1,
          'v1/auth/preference': 1,
          'v1/entitlements': 1,
          'v1/notifications/inbox/unread-count': 1,
          'v1/invites/availability': 1,
          'v1/follows/friends': 1,
          'v1/follows/requests/received': 1,
          [FRIEND_TODOS_PATH]: 1,
          [FRIEND_COMPLETIONS_PATH]: 3,
          // 헤더의 날씨는 친구의 피드에서도 보인다
          'v2/weather': 1,
        }),
      );
    });

    it('오늘 할 일이 없는 친구에게는 독촉 콕을 권하고 다른 날에는 권하지 않는다', async () => {
      // Given
      await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          get: {
            ...FRIEND_SERVER,
            [FRIEND_TODOS_PATH]: ok(createFriendTodoListResponseDto()),
          },
        },
      });
      expect(await screen.findByRole('button', { name: '콕 찌르기' })).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByLabelText('2026년 11월 12일'));

      // Then
      await waitFor(() => expect(screen.queryByRole('button', { name: '콕 찌르기' })).toBeNull());
      expect(screen.getByText('친구가 아직 할 일을 만들지 않았어요')).toBeOnTheScreen();
    });

    it('콕 응원 안내는 콕을 보낼 수 있는 오늘에만 보인다', async () => {
      // Given
      await renderFeed({ params: { friendId: FRIEND_ID }, server: { get: FRIEND_SERVER } });
      expect(await screen.findByText('친구에게 콕 응원을 보내볼까요?')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByLabelText('2026년 11월 12일'));

      // Then
      await waitFor(() => expect(screen.queryByText('친구에게 콕 응원을 보내볼까요?')).toBeNull());
    });

    it('받은 친구 요청에 친구 줄에서 바로 답하고, 마지막 요청까지 답하면 시트와 요청 칸이 사라진다', async () => {
      // Given
      let isPending = true;
      const { httpClient } = await renderFeed({
        server: {
          get: {
            'v1/follows/requests/received': async () =>
              ok(createReceivedRequestsDto(isPending ? {} : { requests: [], totalCount: 0 })),
          },
        },
      });
      httpClient.patch.mockImplementation(async () => {
        isPending = false;
        return ok(createAcceptFriendRequestDto());
      });

      // When
      await fireEvent.press(
        await screen.findByRole('button', { name: '받은 친구 요청 1개에 답하기' }),
      );
      await fireEvent.press(await screen.findByRole('button', { name: '수락' }));

      // Then
      await waitFor(() => expect(screen.queryByRole('button', { name: '수락' })).toBeNull());
      await waitFor(() => expect(screen.queryByTestId('friend-strip-requests')).toBeNull());
      expect(httpClient.patch.mock.calls.map(([path]) => path)).toEqual([
        `v1/follows/${createReceivedRequestsDto().requests[0]?.id}/accept`,
      ]);
    });

    it('친구 피드에서 나를 누르면 내 피드로 돌아온다', async () => {
      // Given
      await renderFeed({ params: { friendId: FRIEND_ID }, server: { get: FRIEND_SERVER } });
      await screen.findByText('친구 독서');

      // When
      await fireEvent.press(screen.getByTestId('friend-strip-me'));

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
      expect(screen.queryByText('친구 독서')).toBeNull();
    });

    it('더는 친구가 아닌 사람의 피드 링크로 열면 내 피드로 돌아온다', async () => {
      // When
      await renderFeed({ params: { friendId: FORMER_FRIEND_ID }, server: { get: FRIEND_SERVER } });

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
      expect(router.setParams).toHaveBeenCalledWith(
        expect.objectContaining({ friendId: undefined }),
      );
    });

    it('보고 있던 친구를 차단하면 친구 줄에서 빠지고 내 피드로 돌아온다', async () => {
      // Given
      let friends = createFriendsListDto();
      const { queryClient } = await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          get: { ...FRIEND_SERVER, 'v1/follows/friends': () => Promise.resolve(ok(friends)) },
        },
      });
      await screen.findByText('친구 독서');
      friends = createFriendsListDto({
        friends: friends.friends.filter((friend) => friend.id !== FRIEND_ID),
        totalCount: 1,
      });

      // When
      await act(async () => {
        await invalidateAfterBlockChange(queryClient);
      });

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
      expect(screen.queryByText('친구 독서')).toBeNull();
      expect(screen.queryByTestId(`friend-strip-item-${FRIEND_ID}`)).toBeNull();
    });

    it('친구인지 확인하는 동안에도 달력을 보이고 그날 할 일을 함께 받기 시작한다', async () => {
      // Given
      const friends = createPendingResponse(ok(createFriendsListDto()));

      // When
      const { httpClient } = await renderFeed({
        params: { friendId: FRIEND_ID },
        server: { get: { ...FRIEND_SERVER, 'v1/follows/friends': () => friends.response } },
      });

      // Then
      expect(await screen.findByTestId('calendar-pager')).toBeOnTheScreen();
      expect(screen.queryByText('친구 독서')).toBeNull();
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith(FRIEND_TODOS_PATH, expect.anything()),
      );

      // When
      await act(async () => friends.settle());

      // Then
      expect(await screen.findByText('친구 독서')).toBeOnTheScreen();
      expect(countGetRequests(httpClient)[FRIEND_TODOS_PATH]).toBe(1);
    });

    it('친구 목록을 읽지 못하면 달력은 둔 채 오류를 보이고 다시 시도하면 친구의 할 일을 보인다', async () => {
      // Given
      silenceConsole('error');
      let isServerDown = true;
      await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          get: {
            ...FRIEND_SERVER,
            'v1/follows/friends': async () => {
              if (isServerDown) {
                throw new ServerError(500);
              }
              return ok(createFriendsListDto());
            },
          },
        },
      });
      expect(await screen.findByText(LOAD_ERROR)).toBeOnTheScreen();
      expect(screen.getByTestId('calendar-pager')).toBeOnTheScreen();
      isServerDown = false;

      // When
      await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

      // Then
      expect(await screen.findByText('친구 독서')).toBeOnTheScreen();
      expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    });

    it('친구의 할 일을 누르면 좁은 화면에서는 상세 화면으로 간다', async () => {
      // Given
      await renderFeed({ params: { friendId: FRIEND_ID }, server: { get: FRIEND_SERVER } });

      // When
      await fireEvent.press(await screen.findByText('친구 독서'));

      // Then
      expect(router.navigate).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]',
        params: { todoId: 31 },
      });
    });
  });

  describe('상세 칸', () => {
    it('좁은 화면에서 댓글을 누르면 상세 화면으로 이동하고 옆 칸을 열지 않는다', async () => {
      // Given
      await renderFeed();
      await screen.findByText('운동');
      const [openWorkout] = screen.getAllByLabelText('댓글');
      if (openWorkout == null) {
        throw new Error('댓글 버튼이 없습니다');
      }

      // When
      await fireEvent.press(openWorkout);

      // Then
      expect(router.navigate).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]',
        params: { todoId: 1 },
      });
      expect(screen.queryByTestId('todo-detail')).toBeNull();
    });

    it('넓은 화면에서 댓글을 누르면 옆 칸에 그 할 일의 상세가 열리고 다른 할 일을 고르면 바뀐다', async () => {
      // Given
      const details = () => new Promise<never>(noop);
      const { httpClient } = await renderFeed({
        width: FOLD_WIDTH,
        server: {
          get: {
            'v1/todos/1/details': details,
            'v1/todos/2/details': details,
            'v1/todos/1/comments': details,
            'v1/todos/2/comments': details,
          },
        },
      });
      await screen.findByText('운동');
      expect(screen.queryByTestId('todo-detail')).toBeNull();
      const [openWorkout, openMeeting] = screen.getAllByLabelText('댓글');
      if (openWorkout == null || openMeeting == null) {
        throw new Error('댓글 버튼이 없습니다');
      }

      // When
      await fireEvent.press(openWorkout);

      // Then
      expect(await screen.findByTestId('todo-detail')).toBeOnTheScreen();
      expect(router.navigate).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith('v1/todos/1/details', expect.anything()),
      );

      // When
      await fireEvent.press(openMeeting);

      // Then
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith('v1/todos/2/details', expect.anything()),
      );
      expect(screen.getByTestId('todo-detail')).toBeOnTheScreen();
    });
  });

  describe('안내와 배너', () => {
    it('가입한 지 얼마 안 됐고 아직 할 일을 끝낸 적이 없으면 시작 체크리스트를 보인다', async () => {
      // When
      await renderFeed({
        server: {
          get: {
            'v1/auth/me': ok(createCurrentUserDto({ createdAt: '2026-11-10T00:00:00.000Z' })),
            'v1/todos/overview': ok({
              hasTodo: true,
              hasCompletedTodo: false,
              hasActiveRepeat: false,
            }),
          },
        },
      });

      // Then
      expect(await screen.findByText('첫 할 일을 만들고 완료해보세요')).toBeOnTheScreen();
    });

    it('시작 체크리스트의 첫 할 일 만들기를 누르면 보는 날짜로 추가 시트를 한 번 연다', async () => {
      // Given
      await renderFeed({
        server: {
          todosByDate: {},
          get: {
            'v1/auth/me': ok(createCurrentUserDto({ createdAt: SIGNED_UP_TODAY })),
            'v1/todos/overview': ok(NO_TODO_OVERVIEW),
          },
        },
      });
      const createStep = await screen.findByRole('button', { name: '첫 할 일 만들기, 미완료' });

      // When
      await act(async () => {
        await fireEvent.press(createStep);
        await fireEvent.press(createStep);
      });

      // Then
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/new',
        params: expect.objectContaining({ date: TODAY }),
      });
    });

    it('알림을 거절했고 오늘 알림이 갈 할 일이 남아 있으면 알림 안내를 보이고 닫으면 사라진다', async () => {
      // Given
      const pushNotification = createPushNotificationGatewayStub();
      pushNotification.getPermission.mockResolvedValue(
        createPushPermissionResponse({ status: 'denied', canAskAgain: false }),
      );
      await renderFeed({
        ports: { pushNotification },
        server: {
          todosByDate: {
            [TODAY]: [
              createTodoDto({
                id: 4,
                title: '저녁 약속',
                startDate: TODAY,
                scheduledTime: new Date(2026, 10, 11, 20).toISOString(),
              }),
            ],
          },
        },
      });
      expect(await screen.findByText('알림이 꺼져 있어요')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByLabelText('알림 안내 닫기'));

      // Then
      await waitFor(() => expect(screen.queryByText('알림이 꺼져 있어요')).toBeNull());
    });

    it('알림이 켜져 있으면 알림 안내를 보이지 않는다', async () => {
      // When
      await renderFeed();
      await screen.findByText('운동');
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByText('알림이 꺼져 있어요')).toBeNull();
    });

    it('오늘 할 일을 다 끝낸 날에는 초대 안내를 보이고 닫으면 사라진다', async () => {
      // Given
      await renderFeed({
        server: {
          get: {
            'v1/invites/availability': ok({ enabled: true }),
            'v1/invites/me': fail(createApiError(ErrorCode.INVITE_2101)),
            'v1/todos/summary': ok(
              createTodoSummaryDto({ completedTodos: 2, completionRate: 100, isComplete: true }),
            ),
          },
        },
      });
      expect(await screen.findByText('친구와 같이 하면 더 오래 이어가요')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByLabelText('오늘은 그만 보기'));

      // Then
      await waitFor(() =>
        expect(screen.queryByText('친구와 같이 하면 더 오래 이어가요')).toBeNull(),
      );
    });

    describe('목록 아래의 차례', () => {
      const INVITE_TITLE = '친구와 같이 하면 더 오래 이어가요';
      const MEMO_TITLE = '메모 탭이 없어졌어요';
      const ALL_DONE_SERVER = {
        'v1/invites/availability': ok({ enabled: true }),
        'v1/todos/summary': ok(
          createTodoSummaryDto({ completedTodos: 2, completionRate: 100, isComplete: true }),
        ),
      };

      it('앞의 안내가 있으면 뒤의 안내는 묻지도 띄우지도 않고, 닫으면 다음 안내가 뜬다', async () => {
        // When
        const { httpClient } = await renderFeed({
          server: {
            get: {
              ...ALL_DONE_SERVER,
              'v1/memos': ok(createMemoListDto([createMemoDto({ content: '장보기' })])),
            },
          },
        });

        // Then
        expect(await screen.findByText(MEMO_TITLE)).toBeOnTheScreen();
        expect(screen.queryByText(INVITE_TITLE)).toBeNull();
        expect(countGetRequests(httpClient)['v1/todos/summary']).toBeUndefined();

        // When
        await fireEvent.press(screen.getByLabelText('메모 내보내기 안내 닫기'));

        // Then
        expect(await screen.findByText(INVITE_TITLE)).toBeOnTheScreen();
        expect(screen.queryByText(MEMO_TITLE)).toBeNull();
      });

      it('앞의 안내를 정하는 동안에는 뒤의 안내를 먼저 띄우지 않는다', async () => {
        // Given
        const memos = createPendingResponse(ok(createMemoListDto([])));

        // When
        await renderFeed({
          server: { get: { ...ALL_DONE_SERVER, 'v1/memos': () => memos.response } },
        });
        await screen.findByText('운동');

        // Then
        expect(screen.queryByText(INVITE_TITLE)).toBeNull();

        // When
        await act(async () => memos.settle());

        // Then
        expect(await screen.findByText(INVITE_TITLE)).toBeOnTheScreen();
      });

      it('앞의 안내를 읽지 못하면 다음 안내로 넘어가고 할 일은 그대로 보인다', async () => {
        // When
        await renderFeed({
          server: {
            get: {
              ...ALL_DONE_SERVER,
              'v1/memos': async () => {
                throw new ServerError(500);
              },
            },
          },
        });

        // Then
        expect(await screen.findByText(INVITE_TITLE)).toBeOnTheScreen();
        expect(screen.getByText('운동')).toBeOnTheScreen();
      });
    });

    it('프리미엄이면 AI 제안을 받아 온다', async () => {
      // When
      const premium = await renderFeed({
        server: {
          get: {
            'v1/entitlements': ok(createEntitlementSnapshotDto({ tier: 'PREMIUM' })),
            'v1/ai/suggestions': () => new Promise<never>(noop),
            'v1/ai/consent': () => new Promise<never>(noop),
          },
        },
      });

      // Then
      await waitFor(() =>
        expect(premium.httpClient.get).toHaveBeenCalledWith('v1/ai/suggestions', expect.anything()),
      );
      expect(screen.queryByText('자주 하는 일을 반복으로 만들어요')).toBeNull();
    });
  });

  describe('캘린더 가져오기 안내', () => {
    const IMPORT_TITLE = '캘린더 일정을 할 일로 가져와보세요';
    const OVERVIEW_PATH = 'v1/todos/overview';
    const EMPTY_ACCOUNT_SERVER = {
      todosByDate: {},
      get: { [OVERVIEW_PATH]: ok(NO_TODO_OVERVIEW) },
    };

    async function waitForTodoRecordRead(
      httpClient: Awaited<ReturnType<typeof renderFeed>>['httpClient'],
    ) {
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith(OVERVIEW_PATH, expect.anything()),
      );
      await act(() => jest.advanceTimersByTimeAsync(0));
    }

    it('할 일이 하나도 없는 계정에는 할 일 기록을 한 번 묻고 안내를 보이고 보인 것을 한 번 센다', async () => {
      // Given
      const analytics = createAnalyticsStub();

      // When
      const { httpClient } = await renderFeed({
        ports: { analytics },
        server: EMPTY_ACCOUNT_SERVER,
      });

      // Then
      expect(await screen.findByText(IMPORT_TITLE)).toBeOnTheScreen();
      expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBe(1);
      expect(getTrackedEvents(analytics, 'todo_import_entry_shown')).toEqual([
        { source: 'feed_card' },
      ]);
    });

    it('안내를 같은 프레임에 두 번 눌러도 가져오기 화면을 한 번 열고 한 번 센다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      await renderFeed({ ports: { analytics }, server: EMPTY_ACCOUNT_SERVER });
      const notice = await screen.findByRole('button', { name: '캘린더에서 가져오기' });

      // When
      await pressTwiceInSameFrame(notice);

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith('/todo-import');
      expect(getTrackedEvents(analytics, 'todo_import_entry_tapped')).toEqual([
        { source: 'feed_card' },
      ]);
    });

    it('닫으면 사라지고 닫았다고 남아 피드를 다시 열어도 그 계정에는 다시 뜨지 않는다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const syncStorage = createMemoryObservableSyncStorage();
      const { di, unmount } = await renderFeed({
        ports: { analytics, syncStorage },
        server: EMPTY_ACCOUNT_SERVER,
      });
      await screen.findByText(IMPORT_TITLE);

      // When
      await fireEvent.press(screen.getByLabelText('캘린더 가져오기 안내 닫기'));
      await waitFor(() => expect(screen.queryByText(IMPORT_TITLE)).toBeNull());
      await unmount();
      await renderScreen(<FeedScreenInStack />, { withLocalDate: true, withOverlay: true, di });
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
      expect(readStoredValue(syncStorage, todoImportFeedEntryStoredValue, ME_ID)).toBe('dismissed');
      expect(getTrackedEvents(analytics, 'todo_import_entry_dismissed')).toEqual([
        { source: 'feed_card' },
      ]);
    });

    it('할 일 기록이 있는 계정은 처음 한 번만 묻고 남겨 피드를 다시 열면 묻지 않는다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const syncStorage = createMemoryObservableSyncStorage();
      const { httpClient, di, unmount } = await renderFeed({
        ports: { analytics, syncStorage },
        server: { todosByDate: {} },
      });
      await waitForTodoRecordRead(httpClient);
      await waitFor(() =>
        expect(readStoredValue(syncStorage, todoImportFeedEntryStoredValue, ME_ID)).toBe('hasTodo'),
      );
      expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBe(1);

      // When
      await unmount();
      await renderScreen(<FeedScreenInStack />, { withLocalDate: true, withOverlay: true, di });
      await screen.findByText('자주 하는 일을 반복으로 만들어요');
      await act(() => jest.advanceTimersByTimeAsync(0));

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
      expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBe(1);
      expect(getTrackedEvents(analytics, 'todo_import_entry_dismissed')).toEqual([]);
    });

    it('오늘 할 일이 보이면 할 일 기록을 묻지 않고 보이지 않는다', async () => {
      // When
      const { httpClient } = await renderFeed({
        server: { get: { [OVERVIEW_PATH]: ok(NO_TODO_OVERVIEW) } },
      });
      await screen.findByText('운동');
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
      expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBeUndefined();
    });

    it('다른 날을 보고 있어도 오늘 목록을 더 받지 않는다', async () => {
      // When
      const { httpClient } = await renderFeed({
        params: { date: TOMORROW },
        server: EMPTY_ACCOUNT_SERVER,
      });
      await screen.findByText(IMPORT_TITLE);

      // Then
      expect(getTodoRequestDates(httpClient).filter((date) => date === TODAY)).toHaveLength(1);
    });

    it('다른 계정에서 닫았어도 이 계정에는 보인다', async () => {
      // Given
      const syncStorage = createMemoryObservableSyncStorage();
      writeStoredValue(syncStorage, todoImportFeedEntryStoredValue, 'dismissed', 'another-account');

      // When
      await renderFeed({ ports: { syncStorage }, server: EMPTY_ACCOUNT_SERVER });

      // Then
      expect(await screen.findByText(IMPORT_TITLE)).toBeOnTheScreen();
    });

    describe('할 일이 생길 때', () => {
      const FIRST_TODO_TITLE = '첫 할 일';
      const CREATE_BUTTON_LABEL = '첫 할 일 만들기';

      /** 피드 옆에서 할 일 만들기 시트의 저장과 같은 mutation을 부른다 */
      function CreateFirstTodoButton() {
        const createTodo = useMutation(useCreateTodoMutationOptions());

        return (
          <Button
            onPress={() =>
              createTodo.mutate({
                ...PLAIN_TODO_CREATION,
                values: createTodoFormValues({ title: FIRST_TODO_TITLE, startDate: TODAY }),
              })
            }
          >
            {CREATE_BUTTON_LABEL}
          </Button>
        );
      }

      /** 할 일이 생겼는지에 따라 서버가 목록·할 일 기록을 다르게 준다 */
      function createAccountServer() {
        const account = { hasCreatedTodo: false };
        const server = {
          todosByDate: {},
          get: {
            'v1/todos': async () =>
              ok(
                createTodoListResponseDto({
                  items: account.hasCreatedTodo
                    ? [createTodoDto({ id: 77, title: FIRST_TODO_TITLE, startDate: TODAY })]
                    : [],
                }),
              ),
            [OVERVIEW_PATH]: async () =>
              ok({ ...NO_TODO_OVERVIEW, hasTodo: account.hasCreatedTodo }),
          },
        };
        return { account, server };
      }

      async function renderFeedWithCreateButton(rendered: Awaited<ReturnType<typeof renderFeed>>) {
        await screen.findByText(IMPORT_TITLE);
        await rendered.unmount();
        await renderScreen(
          <>
            <FeedScreenInStack />
            <CreateFirstTodoButton />
          </>,
          { withLocalDate: true, withOverlay: true, di: rendered.di },
        );
        await screen.findByText(IMPORT_TITLE);
      }

      it('첫 할 일을 만들면 안내가 사라지고 다시 열어도 뜨지 않는다', async () => {
        // Given
        const syncStorage = createMemoryObservableSyncStorage();
        const { account, server } = createAccountServer();
        const rendered = await renderFeed({ ports: { syncStorage }, server });
        rendered.httpClient.post.mockImplementation(async () => {
          account.hasCreatedTodo = true;
          return ok({
            message: 'ok',
            todo: createTodoDto({ id: 77, title: FIRST_TODO_TITLE, startDate: TODAY }),
          });
        });
        await renderFeedWithCreateButton(rendered);

        // When
        await fireEvent.press(screen.getByRole('button', { name: CREATE_BUTTON_LABEL }));

        // Then
        await waitFor(() => expect(screen.queryByText(IMPORT_TITLE)).toBeNull());
        await waitFor(() =>
          expect(readStoredValue(syncStorage, todoImportFeedEntryStoredValue, ME_ID)).toBe(
            'hasTodo',
          ),
        );

        // When
        await rendered.unmount();
        await renderScreen(<FeedScreenInStack />, {
          withLocalDate: true,
          withOverlay: true,
          di: rendered.di,
        });
        await screen.findByText(FIRST_TODO_TITLE);

        // Then
        expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
      });

      it('첫 할 일 만들기가 실패해 낙관적 줄이 되돌아오면 안내가 다시 보이고 기록을 남기지 않는다', async () => {
        // Given
        const syncStorage = createMemoryObservableSyncStorage();
        const { server } = createAccountServer();
        const rendered = await renderFeed({ ports: { syncStorage }, server });
        const failedCreate = createPendingResponse(fail(createApiError(ErrorCode.SYS_0001)));
        rendered.httpClient.post.mockReturnValue(failedCreate.response);
        await renderFeedWithCreateButton(rendered);

        // When
        await fireEvent.press(screen.getByRole('button', { name: CREATE_BUTTON_LABEL }));

        // Then
        await waitFor(() => expect(screen.queryByText(IMPORT_TITLE)).toBeNull());

        // When
        await act(async () => failedCreate.settle());

        // Then
        expect(await screen.findByText(IMPORT_TITLE)).toBeOnTheScreen();
        expect(readStoredValue(syncStorage, todoImportFeedEntryStoredValue, ME_ID)).toBeNull();
      });

      it('가져오기처럼 여러 할 일을 한 번에 쓰면 할 일 기록을 다시 받아 안내가 사라진다', async () => {
        // Given
        // 가져온 일정은 다른 날에 들어가 오늘 목록은 비어 있고, 할 일 기록만 바뀐다
        const { account, server } = createAccountServer();
        const { httpClient, queryClient } = await renderFeed({
          server: { ...server, get: { [OVERVIEW_PATH]: server.get[OVERVIEW_PATH] } },
        });
        await screen.findByText(IMPORT_TITLE);
        expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBe(1);
        account.hasCreatedTodo = true;

        // When
        await act(() => settleTodoBatchWrite(queryClient));

        // Then
        await waitFor(() => expect(screen.queryByText(IMPORT_TITLE)).toBeNull());
        expect(countGetRequests(httpClient)[OVERVIEW_PATH]).toBe(2);
      });
    });

    it('설정에서만 켤 수 있게 캘린더 권한을 거절했으면 할 일 기록도 묻지 않고 보이지 않는다', async () => {
      // Given
      const todoImportSource = createTodoImportSourceStub({
        permission: { status: 'denied', canAskAgain: false },
      });

      // When
      const { httpClient } = await renderFeed({
        ports: { todoImportSource },
        server: EMPTY_ACCOUNT_SERVER,
      });
      await screen.findByText('자주 하는 일을 반복으로 만들어요');

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
      expect(httpClient.get).not.toHaveBeenCalledWith(OVERVIEW_PATH, expect.anything());
    });

    it('할 일 기록을 읽지 못하면 자리를 잡지 않는다', async () => {
      // Given
      const { httpClient } = await renderFeed({
        server: {
          todosByDate: {},
          get: { [OVERVIEW_PATH]: fail(createApiError(ErrorCode.SYS_0001)) },
        },
      });

      // When
      await waitForTodoRecordRead(httpClient);

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
    });

    it('친구 피드에는 보이지 않는다', async () => {
      // When
      await renderFeed({
        params: { friendId: FRIEND_ID },
        server: {
          todosByDate: {},
          get: { ...FRIEND_SERVER, [OVERVIEW_PATH]: ok(NO_TODO_OVERVIEW) },
        },
      });
      await screen.findByText('친구 독서');

      // Then
      expect(screen.queryByText(IMPORT_TITLE)).toBeNull();
    });
  });

  describe('새 기능 소개', () => {
    // 한가할 때 부르는 콜백을 바로 불러 첫 피드가 소개를 여는 데까지 간다
    setupIdleCallbackPerTest();

    it('서버가 켠 새 기능 소개를 첫 피드에서 한 번 열고, 다시 볼 카드를 남겨 닫을 수 있게 한다', async () => {
      // Given
      const jsonFetcher = createJsonFetcherStub();
      jsonFetcher.get.mockResolvedValue(CAMPAIGN_CONFIG);

      // When
      await renderFeed({ ports: { jsonFetcher }, guard: 'closed' });

      // Then
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/whats-new',
          params: { releaseId: RELEASE_2_0_0.id, source: 'auto' },
        }),
      );
      expect(await screen.findByText('새로운 기능을 만나보세요')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByLabelText('새로운 기능 카드 닫기'));

      // Then
      await waitFor(() => expect(screen.queryByText('새로운 기능을 만나보세요')).toBeNull());
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it('가입한 날에는 소개를 열지 않고 다음 날이 되면 연다', async () => {
      // Given
      const jsonFetcher = createJsonFetcherStub();
      jsonFetcher.get.mockResolvedValue(CAMPAIGN_CONFIG);
      const { unmount, di } = await renderFeed({
        ports: { jsonFetcher },
        guard: 'closed',
        server: { get: { 'v1/auth/me': ok(createCurrentUserDto({ createdAt: SIGNED_UP_TODAY })) } },
      });
      await screen.findByText('운동');
      await waitFor(() => expect(jsonFetcher.get).toHaveBeenCalled());
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));
      expect(router.push).not.toHaveBeenCalled();
      await unmount();

      // When
      jest.setSystemTime(TODAY_NOON.getTime() + DAY_MS);
      await renderScreen(<FeedScreenInStack />, { withLocalDate: true, withOverlay: true, di });

      // Then
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/whats-new',
          params: { releaseId: RELEASE_2_0_0.id, source: 'auto' },
        }),
      );
    });

    it('알림 화면을 닫은 뒤에는 소개를 이어 열지 않고 다음에 앱을 켤 때 연다', async () => {
      // Given
      const jsonFetcher = createJsonFetcherStub();
      jsonFetcher.get.mockResolvedValue(CAMPAIGN_CONFIG);
      const { unmount, di, pushOnboardingGuardStore } = await renderFeed({
        ports: { jsonFetcher },
        guard: 'open',
      });
      await waitFor(() => expect(router.push).toHaveBeenCalledWith('/onboarding/notifications'));

      // When
      await act(() => pushOnboardingGuardStore.markRendered('closed'));
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);

      // When
      await unmount();
      await renderScreen(<FeedScreenInStack />, { withLocalDate: true, withOverlay: true, di });

      // Then
      await waitFor(() =>
        expect(router.push).toHaveBeenLastCalledWith({
          pathname: '/whats-new',
          params: { releaseId: RELEASE_2_0_0.id, source: 'auto' },
        }),
      );
    });

    it('알림 화면을 열지 아직 정하지 못했으면 새 기능 소개를 열지 않는다', async () => {
      // Given
      const jsonFetcher = createJsonFetcherStub();
      jsonFetcher.get.mockResolvedValue(CAMPAIGN_CONFIG);
      await renderFeed({ ports: { jsonFetcher }, guard: 'pending' });
      await screen.findByText('운동');

      // When
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));

      // Then
      expect(router.push).not.toHaveBeenCalled();
      expect(screen.queryByText('새로운 기능을 만나보세요')).toBeNull();
    });
  });

  describe('말풍선', () => {
    setupViewMeasurePerTest({
      measure: [0, 0, 44, 44, 16, 300],
      measureInWindow: [16, 300, 44, 44],
    });

    async function renderFeedWithCoachmarks({
      seen = [],
      ...options
    }: RenderFeedOptions & { seen?: readonly CoachmarkKind[] }) {
      const analytics = createAnalyticsStub();
      const { syncStorage, records } = createCoachmarkStorage(
        seen.map((kind) => ({ accountId: ME_ID, kind })),
      );
      const feed = await renderFeed({ ...options, ports: { syncStorage, analytics } });

      return {
        ...feed,
        records,
        getShownCoachmarks: () => getTrackedEvents(analytics, 'coachmark_shown'),
      };
    }

    it('앞서 뜰 알림 화면이 없다고 정해지면 친구가 없는 계정에 친구 줄 안내를 띄우고, 피드를 내리면 닫는다', async () => {
      // Given
      const { records, getShownCoachmarks } = await renderFeedWithCoachmarks({ guard: 'closed' });
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);
      expect(getShownCoachmarks()).toEqual([{ kind: 'friend-strip' }]);

      // When
      await fireEvent(getFeedScroll(), 'scrollBeginDrag');

      // Then
      await waitFor(() => expect(screen.queryByTestId('hint-popover')).toBeNull());
      expect(records.hasSeen({ accountId: ME_ID, kind: 'friend-strip' })).toBe(true);
    });

    it('알림 화면을 열지 아직 정하지 못했으면 안내를 띄우지 않는다', async () => {
      // Given
      const { getShownCoachmarks } = await renderFeedWithCoachmarks({ guard: 'pending' });
      await screen.findByText('운동');

      // When
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));

      // Then
      expect(screen.queryByTestId('hint-popover')).toBeNull();
      expect(getShownCoachmarks()).toEqual([]);
    });

    it('가입한 날 체크리스트에 친구 초대가 있으면 친구 줄 안내 대신 고양이 안내부터 띄우고, 내려도 본 것으로 남기지 않는다', async () => {
      // Given
      const { records, getShownCoachmarks } = await renderFeedWithCoachmarks({
        guard: 'closed',
        server: {
          get: {
            'v1/auth/me': ok(createCurrentUserDto({ createdAt: SIGNED_UP_TODAY })),
            'v1/todos/overview': ok(NO_TODO_OVERVIEW),
            'v1/invites/availability': ok({ enabled: true }),
          },
        },
      });
      await screen.findByRole('button', { name: /친구 1명 초대하기/ });
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);

      // When
      await fireEvent(getFeedScroll(), 'scrollBeginDrag');

      // Then
      expect(getShownCoachmarks()).toEqual([{ kind: 'quick-voice' }]);
      expect(records.hasSeen({ accountId: ME_ID, kind: 'friend-strip' })).toBe(false);
    });

    it('친구 줄 안내가 남은 동안에는 고양이 안내를 띄우지 않고, 닫은 뒤에 띄운다', async () => {
      // Given
      const { getShownCoachmarks } = await renderFeedWithCoachmarks({ guard: 'closed' });
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);
      await fireEvent.press(screen.getByRole('tab', { name: '월 보기' }));
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));
      expect(getShownCoachmarks()).toEqual([{ kind: 'friend-strip' }]);

      // When
      await fireEvent(getFeedScroll(), 'scrollBeginDrag');
      await fireEvent(getFeedScroll(), 'scrollEndDrag');

      // Then
      await waitFor(
        () =>
          expect(getShownCoachmarks()).toEqual([{ kind: 'friend-strip' }, { kind: 'quick-voice' }]),
        POPOVER_WAIT,
      );
    });

    it('피드가 움직이는 동안에는 년 보기 안내를 내렸다가 멈추면 다시 띄우고 본 것으로 남기지 않는다', async () => {
      // Given
      const { records, getShownCoachmarks } = await renderFeedWithCoachmarks({
        guard: 'closed',
        seen: ['friend-strip', 'quick-voice'],
      });
      await fireEvent.press(await screen.findByRole('tab', { name: '월 보기' }));
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);
      expect(getShownCoachmarks()).toEqual([{ kind: 'calendar-year' }]);

      // When
      await fireEvent(getFeedScroll(), 'momentumScrollBegin');

      // Then
      await waitFor(() => expect(screen.queryByTestId('hint-popover')).toBeNull());
      expect(records.hasSeen({ accountId: ME_ID, kind: 'calendar-year' })).toBe(false);

      // When
      await fireEvent(getFeedScroll(), 'momentumScrollEnd');

      // Then
      expect(await screen.findByTestId('hint-popover', {}, POPOVER_WAIT)).toBeOnTheScreen();
    });

    it('반복을 미리 만드는 기간을 넘긴 날을 보면 안내 줄을 두고, 진행 중인 반복이 있으면 설명을 스스로 띄운다', async () => {
      // When
      const { httpClient, getShownCoachmarks } = await renderFeedWithCoachmarks({
        params: { date: BEYOND_REPEAT_HORIZON },
        guard: 'closed',
        seen: ['friend-strip', 'quick-voice'],
        server: { get: { 'v1/todos/overview': ok(ACTIVE_REPEAT_OVERVIEW) } },
      });

      // Then
      expect(await screen.findByTestId('repeat-horizon-hint')).toBeOnTheScreen();
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);
      expect(getShownCoachmarks()).toEqual([{ kind: 'repeat-horizon' }]);
      expect(countGetRequests(httpClient)['v1/todos/overview']).toBe(1);
    });

    it('알림 화면을 열지 아직 정하지 못했으면 진행 중인 반복이 있어도 반복 설명을 미룬다', async () => {
      // Given
      const { getShownCoachmarks } = await renderFeedWithCoachmarks({
        params: { date: BEYOND_REPEAT_HORIZON },
        guard: 'pending',
        seen: ['friend-strip', 'quick-voice'],
        server: { get: { 'v1/todos/overview': ok(ACTIVE_REPEAT_OVERVIEW) } },
      });
      await screen.findByTestId('repeat-horizon-hint');

      // When
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));

      // Then
      expect(getShownCoachmarks()).toEqual([]);
    });

    it('월 보기를 처음 열면 년 보기 안내를 띄우고, 년 보기를 열면 끝낸다', async () => {
      // Given
      const { records, getShownCoachmarks } = await renderFeedWithCoachmarks({
        guard: 'closed',
        seen: ['friend-strip', 'quick-voice'],
      });
      await screen.findByText('운동');
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));
      expect(getShownCoachmarks()).toEqual([]);

      // When
      await fireEvent.press(screen.getByRole('tab', { name: '월 보기' }));

      // Then
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);
      expect(getShownCoachmarks()).toEqual([{ kind: 'calendar-year' }]);

      // When
      await fireEvent.press(screen.getByRole('tab', { name: '년 보기' }));

      // Then
      await waitFor(() => expect(screen.queryByTestId('hint-popover')).toBeNull());
      expect(records.hasSeen({ accountId: ME_ID, kind: 'calendar-year' })).toBe(true);
    });

    it('고양이 안내가 남은 동안에는 월 보기를 열어도 년 보기 안내를 미룬다', async () => {
      // Given
      const { records, getShownCoachmarks } = await renderFeedWithCoachmarks({
        guard: 'closed',
        seen: ['friend-strip'],
      });
      await screen.findByTestId('hint-popover', {}, POPOVER_WAIT);

      // When
      await fireEvent.press(screen.getByRole('tab', { name: '월 보기' }));
      await act(() => jest.advanceTimersByTimeAsync(POPOVER_WAIT.timeout));

      // Then
      expect(getShownCoachmarks()).toEqual([{ kind: 'quick-voice' }]);
      expect(records.hasSeen({ accountId: ME_ID, kind: 'calendar-year' })).toBe(false);
    });

    it('보는 날이 미리 만드는 기간 안이면 반복 안내 줄을 두지 않는다', async () => {
      // When
      await renderFeed();
      await screen.findByText('운동');

      // Then
      expect(screen.queryByTestId('repeat-horizon-hint')).toBeNull();
    });
  });

  describe('로딩과 오류', () => {
    it('이미 쓰던 사람은 서버를 기다리지 않고 기기에 남은 할 일을 바로 본다', async () => {
      // Given
      const lastVisit = await renderFeed();
      await screen.findByText('운동');
      await lastVisit.unmount();
      const offlineServer = createHttpClientStub();
      offlineServer.get.mockImplementation(() => new Promise<never>(noop));

      // When
      await renderFeed({
        ports: { httpClient: offlineServer, queryClient: lastVisit.queryClient },
      });

      // Then
      expect(screen.getByText('운동')).toBeOnTheScreen();
    });

    it('목록을 받는 동안에는 할 일 대신 자리 표시를 보이고 받은 뒤 할 일을 보인다', async () => {
      // Given
      const todos = createPendingResponse(ok(createTodoListResponseDto({ items: [WORKOUT] })));

      // When
      await renderFeed({ server: { get: { 'v1/todos': () => todos.response } } });

      // Then
      expect(screen.queryByText('운동')).toBeNull();
      expect(screen.queryByText(LOAD_ERROR)).toBeNull();

      // When
      await act(async () => todos.settle());

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
    });

    it('목록 조회가 실패하면 오류를 보이고 다시 시도하면 목록을 받는다', async () => {
      // Given
      silenceConsole('error');
      let isServerDown = true;
      await renderFeed({
        server: {
          get: {
            'v1/todos': async () => {
              if (isServerDown) {
                throw new ServerError(500);
              }
              return ok(createTodoListResponseDto({ items: [WORKOUT] }));
            },
          },
        },
      });
      expect(await screen.findByText(LOAD_ERROR)).toBeOnTheScreen();
      expect(screen.getByLabelText('내 할 일 보기')).toBeOnTheScreen();
      isServerDown = false;

      // When
      await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
      expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    });

    it('목록 조회가 실패한 뒤 당겨서 새로고침해도 목록을 받는다', async () => {
      // Given
      silenceConsole('error');
      let isServerDown = true;
      await renderFeed({
        server: {
          get: {
            'v1/todos': async () => {
              if (isServerDown) {
                throw new ServerError(500);
              }
              return ok(createTodoListResponseDto({ items: [WORKOUT] }));
            },
          },
        },
      });
      await screen.findByText(LOAD_ERROR);
      isServerDown = false;

      // When
      await act(async () => getFeedScroll().props.refreshControl.props.onRefresh());

      // Then
      expect(await screen.findByText('운동')).toBeOnTheScreen();
    });

    it('당겨서 새로고침하면 보고 있는 날의 목록과 카테고리를 다시 받는다', async () => {
      // Given
      const { httpClient } = await renderFeed();
      await screen.findByText('운동');

      // When
      await act(async () => getFeedScroll().props.refreshControl.props.onRefresh());

      // Then
      await waitFor(() => expect(getTodoRequestDates(httpClient)).toEqual([TODAY, TODAY]));
      expect(countGetRequests(httpClient)['v1/todo-categories']).toBe(2);
    });
  });
});
