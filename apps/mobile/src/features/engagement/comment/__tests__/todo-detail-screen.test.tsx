import { nudgeThanksPreviewResponseSchema } from '@aido/api/contracts/nudge/v1';
import { ErrorCode, HttpStatus } from '@aido/api/errors';
import { fail, ok } from '@src/core/errors/result';
import '@src/shared/i18n/init';
import type { HttpClient } from '@src/core/ports/http-client';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import {
  createTodoDetailsDto,
  createTodoDto,
  createTodoItemResponseDto,
  createTodoListResponseDto,
} from '@src/features/planning/todo/__tests__/todo.fixtures';
import { TodoPolicy } from '@src/features/planning/todo/domains/todo.model';
import { updateCachedTodo } from '@src/features/planning/todo/queries/todo-cache';
import { invalidateAfterBlockChange } from '@src/features/social/moderation/queries/moderation-cache';
import { DRAFT_SAVE_DELAY_MS } from '@src/shared/draft/use-form-draft-autosave';
import { NetworkError, ServerError } from '@src/shared/errors/infra-error';
import {
  createAnalyticsStub,
  createAppLifecycleGatewayStub,
  createClipboardGatewayStub,
  createHttpClientStub,
  createMemorySyncStorage,
  createPendingResponse,
  createRouteParamsFake,
  createTestDi,
  deliverQueryNotifications,
  respondByPath,
  createApiError,
  setupViewMeasurePerTest,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { layoutOpenMenu } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { KeyboardController } from 'react-native-keyboard-controller';

import TodoDetailRoute from '../../../../../app/(app)/todo/[todoId]';
import { TODO_COMMENT_INPUT_NATIVE_ID } from '../constants/todo-comment.constants';
import { createTodoCommentDto, TODO_ID } from './todo-comment.fixtures';

const COMMENT_ID = 'ckcomment0001';
const USER_ID = 'clz7x5p8k0001qz0z8z8z8z8z';
const FRIEND_ID = 'clz7x5p8k0002qz0z8z8z8z8z';
const CREATED_AT = '2026-08-15T09:00:00.000Z';
/** 새 댓글은 연결 실패를 두 번 더 시도해 1.5초 뒤에 실패로 끝난다 */
const RETRY_WAIT = { timeout: 4000 };

/** 하트는 꾸밈이라 스크린리더에 숨겨져 있다 */
const HIDDEN = { includeHiddenElements: true };

const PAGINATION = {
  previousCursor: null,
  nextCursor: null,
  hasPrevious: false,
  hasNext: false,
  size: 30,
};

const COMMENT_DTO = createTodoCommentDto({ id: COMMENT_ID });

const OWNER_PERMISSIONS = { canEdit: true, canComment: true, canNudge: false, canThank: false };

function createDetailsDto(overrides: Record<string, unknown> = {}) {
  return {
    ...createTodoDetailsDto({
      todo: createTodoDto({ id: TODO_ID, userId: USER_ID, title: '운동하기' }),
      owner: { id: USER_ID, name: '나', userTag: 'TEST2025', profileImage: null },
      permissions: OWNER_PERMISSIONS,
      metrics: { viewCount: 3, commentCount: 1 },
    }),
    ...overrides,
  };
}

const THANKS_PREVIEW_PATH = `v1/nudges/todos/${TODO_ID}/thanks`;

const FRIEND_DETAILS = {
  owner: { id: FRIEND_ID, name: '안드친구', userTag: 'FRIEND01', profileImage: null },
  permissions: { canEdit: false, canComment: true, canNudge: false, canThank: false },
};

interface RenderTodoDetailOptions {
  /** 상세 응답 덮어쓰기. 함수면 받을 때마다 지금 서버 상태로 답한다 */
  details?: Record<string, unknown> | (() => Record<string, unknown>);
  threadItems?: unknown[];
  listItems?: ReturnType<typeof createTodoDto>[];
  analytics?: ReturnType<typeof createAnalyticsStub>;
  /** 고마움 현황 응답. 넘기면 콕 답장·감사를 켠 서버다 */
  thanksPreview?: () => ReturnType<HttpClient['get']>;
  /** 기기 초안 저장소. 같은 저장소로 다시 그리면 앱을 다시 연 것과 같다 */
  draftStorage?: ReturnType<typeof createMemorySyncStorage>;
  appLifecycle?: ReturnType<typeof createAppLifecycleGatewayStub>;
}

const THREAD_ITEM = {
  comment: COMMENT_DTO,
  previewReply: null,
  replySummary: { totalCount: 0, hiddenCount: 0, participantAuthors: [] },
};

async function renderTodoDetail({
  details,
  threadItems,
  listItems = [],
  analytics = createAnalyticsStub(),
  thanksPreview,
  draftStorage,
  appLifecycle = createAppLifecycleGatewayStub(),
}: RenderTodoDetailOptions = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async (path: string) => {
    if (thanksPreview != null && path === 'v1/nudges/interactions/availability') {
      return ok({ enabled: true });
    }
    if (thanksPreview != null && path === THANKS_PREVIEW_PATH) {
      return thanksPreview();
    }
    if (path === 'v1/auth/me') {
      return ok(createCurrentUserDto({ userId: USER_ID }));
    }
    if (path === `v1/todos/${TODO_ID}/details`) {
      return ok(createDetailsDto(typeof details === 'function' ? details() : details));
    }
    if (path === 'v1/auth/preference') {
      return ok(createPreferenceDto());
    }
    if (path === 'v1/todos') {
      return ok(createTodoListResponseDto({ items: listItems }));
    }
    return ok({
      items: threadItems ?? [THREAD_ITEM],
      pagination: PAGINATION,
      anchor: null,
    });
  });
  jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: String(TODO_ID) });

  const view = await renderScreen(<TodoDetailRoute />, {
    di: createTestDi({
      ports: {
        httpClient,
        analytics,
        clipboard: createClipboardGatewayStub(),
        ...(draftStorage != null && { draftStorage }),
        appLifecycle,
      },
    }),
    withLocalDate: true,
    withOverlay: true,
  });
  await screen.findByTestId('todo-comment-input-0');
  await screen.findByTestId('todo-comment-count');

  return { ...view, httpClient };
}

function getHeaderBack(label: string) {
  const [headerBack] = screen.getAllByLabelText(label);
  if (headerBack == null) {
    throw new Error('헤더 뒤로가기를 찾지 못했다');
  }

  return headerBack;
}

describe('TodoDetailRoute', () => {
  it('내 할 일이면 헤더의 더보기가 할 일 메뉴를 연다', async () => {
    // Given
    await renderTodoDetail();

    // When
    await fireEvent.press(await screen.findByRole('button', { name: '더 보기' }));

    // Then
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/todo/[todoId]/actions',
      params: { todoId: TODO_ID, date: expect.any(String) },
    });
  });

  it('친구의 할 일이면 헤더에 할 일 메뉴가 없다', async () => {
    // When
    await renderTodoDetail({ details: FRIEND_DETAILS });

    // Then
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
  });

  it.each([
    { state: 'AVAILABLE', label: '운동하기, 콕 찌르기' },
    { state: 'SENT', label: '운동하기, 이미 콕 찔렀어요' },
  ])('친구 할 일의 콕 상태가 $state이면 "$label" 버튼을 보인다', async ({ state, label }) => {
    // When
    await renderTodoDetail({
      details: {
        ...FRIEND_DETAILS,
        todo: {
          ...createTodoDto({ id: TODO_ID, userId: FRIEND_ID, title: '운동하기' }),
          nudgeAvailability: { state, availableAt: null },
        },
      },
    });

    // Then
    expect(await screen.findByRole('button', { name: label })).toBeOnTheScreen();
  });

  describe('할 일 상세 입력창과 키보드', () => {
    it('입력창은 키보드가 열린 채 첫 탭에 보내기가 눌리고 제스처 영역과 같은 id를 쓴다', async () => {
      // Given
      await renderTodoDetail();

      // When
      const input = screen.getByTestId('todo-comment-input-0');
      const composerScrolls = screen.container.queryAll(
        ({ props }) => props.keyboardShouldPersistTaps === 'always',
      );

      // Then
      expect(input.props.nativeID).toBe(TODO_COMMENT_INPUT_NATIVE_ID);
      expect(composerScrolls).toHaveLength(1);
    });

    it('답글 달기를 누르면 화면 이동 없이 같은 입력창이 답글 모드가 되고 뒤로가기가 작성기부터 닫는다', async () => {
      // Given
      await renderTodoDetail();

      // When
      await fireEvent.press(screen.getByTestId(`todo-comment-reply-${COMMENT_ID}`));

      // Then
      expect(await screen.findByTestId('todo-comment-composer-target')).toBeOnTheScreen();
      expect(screen.getByPlaceholderText('답글 달기')).toBeOnTheScreen();

      // When
      await fireEvent.press(getHeaderBack('작성 닫기'));

      // Then
      await waitFor(() => expect(screen.queryByTestId('todo-comment-composer-target')).toBeNull());
      expect(KeyboardController.dismiss).toHaveBeenCalledWith({ animated: false });
      expect(router.back).not.toHaveBeenCalled();
    });

    it('댓글을 고치는 중이면 뒤로가기가 화면보다 작성기를 먼저 닫는다', async () => {
      // Given
      await renderTodoDetail({
        threadItems: [
          {
            comment: { ...COMMENT_DTO, viewer: { ...COMMENT_DTO.viewer, canEdit: true } },
            previewReply: null,
            replySummary: { totalCount: 0, hiddenCount: 0, participantAuthors: [] },
          },
        ],
      });
      await fireEvent(
        screen.getByTestId(`todo-comment-body-${COMMENT_ID}`),
        'accessibilityAction',
        { nativeEvent: { actionName: 'edit' } },
      );
      await screen.findByTestId('todo-comment-composer-target');
      jest.mocked(router.back).mockClear();

      // When
      await fireEvent.press(getHeaderBack('작성 닫기'));

      // Then
      await waitFor(() => expect(screen.queryByTestId('todo-comment-composer-target')).toBeNull());
      expect(router.back).not.toHaveBeenCalled();
    });

    it('새 댓글을 쓰는 중이면 뒤로가기가 화면을 닫는다', async () => {
      // Given
      await renderTodoDetail();
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '쓰다 만 글');
      jest.mocked(router.back).mockClear();

      // When
      await fireEvent.press(getHeaderBack('뒤로 가기'));

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
    });

    it('댓글을 보내는 중에는 초안을 지키려고 뒤로가기를 막는다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      const pending = createPendingResponse(fail(createApiError('SYS_0002', { message: '거절' })));
      httpClient.post.mockReturnValue(pending.response);
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '보내는 글');

      // When
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      await waitFor(() => expect(getHeaderBack('뒤로 가기')).toBeDisabled());

      // When
      await act(async () => pending.settle());

      // Then
      await waitFor(() => expect(getHeaderBack('뒤로 가기')).toBeEnabled());
      expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('보내는 글');
    });

    it('서버가 거절해 댓글을 못 보내도 입력값이 그대로 남는다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      httpClient.post.mockResolvedValue(fail(createApiError('SYS_0002', { message: '거절' })));

      // When
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '남아야 하는 글');
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('남아야 하는 글'),
      );
    });

    it('보내면 입력을 비우고 키보드를 내린다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      jest.mocked(KeyboardController.dismiss).mockClear();
      httpClient.post.mockResolvedValue(
        ok({
          comments: [
            {
              id: 'ckcomment0002',
              threadId: 'ckcomment0002',
              parentId: null,
              depth: 0,
              author: { ...COMMENT_DTO.author },
              content: '보낸 글',
              isDeleted: false,
              isAuthorBlocked: false,
              isEdited: false,
              replyTo: null,
              likeCount: 0,
              replyCount: 0,
              viewer: {
                isLiked: false,
                canEdit: true,
                canDelete: true,
                canReply: true,
                canReport: false,
                canBlock: false,
              },
              createdAt: CREATED_AT,
              editedAt: null,
            },
          ],
        }),
      );

      // When
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '보낸 글');
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-comment-input-0').props.value).toBe(''));
      expect(KeyboardController.dismiss).toHaveBeenCalled();
    });

    it('오프라인에서 보내면 멈추지 않고 실패해 입력값이 남고 다시 보낼 수 있다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      httpClient.post.mockRejectedValue(new NetworkError());
      onlineManager.setOnline(false);

      try {
        // When
        await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '오프라인 글');
        await fireEvent.press(screen.getByTestId('todo-comment-submit'));

        // Then
        await waitFor(() => expect(httpClient.post).toHaveBeenCalled());
        await waitFor(
          () => expect(screen.getByTestId('todo-comment-submit')).toBeEnabled(),
          RETRY_WAIT,
        );
        expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('오프라인 글');
      } finally {
        onlineManager.setOnline(true);
      }
    });
  });

  describe('댓글 이어 쓰기', () => {
    it('다섯 개까지 이어 쓰면 더하기가 사라지고 한 번의 요청에 쓴 순서대로 보낸다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      httpClient.post.mockResolvedValue(fail(createApiError('SYS_0002', { message: '거절' })));
      const contents = ['하나', '둘', '셋', '넷', '다섯'];

      // When
      for (const [index, content] of contents.entries()) {
        if (index > 0) {
          await fireEvent.press(await screen.findByRole('button', { name: '댓글 더 이어 쓰기' }));
        }
        await fireEvent.changeText(
          await screen.findByTestId(`todo-comment-input-${index}`),
          content,
        );
      }

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-comment-submit')).toBeEnabled());
      expect(screen.queryByRole('button', { name: '댓글 더 이어 쓰기' })).toBeNull();

      // When
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post).toHaveBeenCalledWith(
        `v1/todos/${TODO_ID}/comments`,
        expect.objectContaining({
          items: contents.map((content) => expect.objectContaining({ content })),
        }),
      );
    });
  });

  describe('댓글 초안', () => {
    setupFakeTimersPerTest({ advanceTimers: true });

    it('고치다 만 댓글이 그사이 다른 곳에서 바뀌었으면 낡은 초안을 버리고 새 글과 까닭을 보인다', async () => {
      // Given
      const draftStorage = createMemorySyncStorage();
      const editableComment = { ...COMMENT_DTO, viewer: { ...COMMENT_DTO.viewer, canEdit: true } };
      const toThreadItems = (comment: typeof COMMENT_DTO) => [
        {
          comment,
          previewReply: null,
          replySummary: { totalCount: 0, hiddenCount: 0, participantAuthors: [] },
        },
      ];
      const startEditing = () =>
        fireEvent(screen.getByTestId(`todo-comment-body-${COMMENT_ID}`), 'accessibilityAction', {
          nativeEvent: { actionName: 'edit' },
        });
      const { unmount } = await renderTodoDetail({
        draftStorage,
        threadItems: toThreadItems(editableComment),
      });
      await startEditing();
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '고치다 만 글');
      await act(() => jest.advanceTimersByTimeAsync(DRAFT_SAVE_DELAY_MS));
      await unmount();

      // When
      await renderTodoDetail({
        draftStorage,
        threadItems: toThreadItems({
          ...editableComment,
          content: '다른 기기에서 고친 글',
          isEdited: true,
          editedAt: '2026-08-15T10:00:00.000Z',
        }),
      });
      await startEditing();

      // Then
      expect(
        await screen.findByText('댓글이 다른 곳에서 수정되어 저장하지 않은 내용은 삭제했어요'),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('다른 기기에서 고친 글');
    });

    it('새 댓글을 쓰다 화면을 떠난 뒤 앱을 다시 열어 같은 할 일을 열면 쓰던 글이 입력창에 돌아온다', async () => {
      // Given
      const draftStorage = createMemorySyncStorage();
      const { unmount } = await renderTodoDetail({ draftStorage });
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '쓰다 만 댓글');
      await act(() => jest.advanceTimersByTimeAsync(DRAFT_SAVE_DELAY_MS));
      await unmount();

      // When
      await renderTodoDetail({ draftStorage });

      // Then
      await waitFor(() =>
        expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('쓰다 만 댓글'),
      );
      await waitFor(() => expect(screen.getByTestId('todo-comment-submit')).toBeEnabled());
    });
  });

  describe('답글 대상이 사라진 때', () => {
    it('답을 쓰는 사이 그 댓글이 지워지면 까닭을 알리고 쓴 글을 새 댓글로 남긴다', async () => {
      // Given
      const threadItems = [THREAD_ITEM];
      const { httpClient } = await renderTodoDetail({ threadItems });
      httpClient.post.mockResolvedValue(
        fail(createApiError(ErrorCode.TODO_0833, { message: '삭제된 댓글' })),
      );
      threadItems.length = 0;
      await fireEvent.press(screen.getByTestId(`todo-comment-reply-${COMMENT_ID}`));
      await screen.findByTestId('todo-comment-composer-target');
      await fireEvent.changeText(screen.getByTestId('todo-comment-input-0'), '힘내!');

      // When
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      expect(
        await screen.findByText('답글을 달 댓글이 삭제됐어요. 쓴 글은 새 댓글로 남겨뒀어요'),
      ).toBeOnTheScreen();
      await waitFor(() => expect(screen.queryByTestId('todo-comment-composer-target')).toBeNull());
      expect(screen.queryByTestId(`todo-comment-body-${COMMENT_ID}`)).toBeNull();
      expect(screen.getByTestId('todo-comment-input-0').props.value).toBe('힘내!');

      // When
      await fireEvent.press(screen.getByTestId('todo-comment-submit'));

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
      expect(httpClient.post).toHaveBeenLastCalledWith(`v1/todos/${TODO_ID}/comments`, {
        parentId: null,
        items: [expect.objectContaining({ content: '힘내!' })],
      });
    });
  });

  describe('할 일 상세 카드', () => {
    it('친구 할 일은 작성자 줄이 보이고 체크박스는 읽기 전용이다', async () => {
      // Given
      await renderTodoDetail({ details: FRIEND_DETAILS });

      // When
      const checkbox = await screen.findByTestId('todo-detail-checkbox');

      // Then
      expect(screen.getByTestId('todo-detail-owner')).toHaveTextContent('안드친구');
      expect(checkbox).toBeDisabled();
    });

    it('친구의 반복 할 일은 규칙을 몰라 반복이라고만 보이고 내 목록을 받지 않는다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail({
        details: {
          ...FRIEND_DETAILS,
          todo: createTodoDto({ id: TODO_ID, recurrenceGroupId: 'series-1' }),
        },
      });

      // When
      const label = await screen.findByText('반복');

      // Then
      expect(label).toBeOnTheScreen();
      expect(httpClient.get).not.toHaveBeenCalledWith('v1/todos', expect.anything());
    });

    it('내 반복 할 일은 시작일 목록에서 규칙을 읽어 요약을 보인다', async () => {
      // Given
      const repeat = { frequency: 'DAILY' as const, end: { type: 'NEVER' as const } };

      // When
      await renderTodoDetail({
        details: { todo: createTodoDto({ id: TODO_ID, recurrenceGroupId: 'series-1' }) },
        listItems: [createTodoDto({ id: TODO_ID, recurrenceGroupId: 'series-1', repeat })],
      });

      // Then
      expect(await screen.findByText('매일')).toBeOnTheScreen();
    });

    it('지웠거나 볼 수 없게 된 할 일은 본문과 입력창 대신 안내 하나만 보이고 뒤로 갈 수 있다', async () => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockImplementation(async (path: string) => {
        if (path === `v1/todos/${TODO_ID}/details`) {
          return fail(createApiError(ErrorCode.TODO_0801, { message: '없음' }));
        }
        return ok({ items: [], pagination: PAGINATION, anchor: null });
      });
      jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: String(TODO_ID) });

      // When
      await renderScreen(<TodoDetailRoute />, {
        di: createTestDi({ ports: { httpClient } }),
        withLocalDate: true,
        withOverlay: true,
      });

      // Then
      expect(await screen.findByTestId('todo-unavailable')).toBeOnTheScreen();
      expect(screen.queryByTestId('todo-comment-composer')).toBeNull();

      // When
      await fireEvent.press(screen.getByText('뒤로 가기'));

      // Then
      expect(router.back).toHaveBeenCalled();
    });

    it('링크로 바로 열어 돌아갈 화면이 없으면 볼 수 없는 할 일의 뒤로 가기가 피드로 간다', async () => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockImplementation(async (path: string) => {
        if (path === `v1/todos/${TODO_ID}/details`) {
          return fail(createApiError(ErrorCode.TODO_0801, { message: '없음' }));
        }
        return ok({ items: [], pagination: PAGINATION, anchor: null });
      });
      jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: String(TODO_ID) });
      jest.mocked(router.canGoBack).mockReturnValue(false);
      await renderScreen(<TodoDetailRoute />, {
        di: createTestDi({ ports: { httpClient } }),
        withLocalDate: true,
        withOverlay: true,
      });

      // When
      await fireEvent.press(await screen.findByText('뒤로 가기'));

      // Then
      expect(router.replace).toHaveBeenCalledWith('/feed');
    });
  });

  describe('상세와 댓글을 함께 기다리는 동안', () => {
    /** Expo Router가 전환을 마치면 route에서 지우는 내부 param(useScreens의 transitionEnd) */
    const ROUTER_NO_ANIMATION_PARAM = '__internal_expo_router_no_animation';
    /** 응답을 기다리는 동안 조회 결과가 다시 만들어지는 상한. 끝나는 렌더는 한 자리 수다 */
    const PENDING_RENDER_LIMIT = 100;

    /** 화면을 연 직후 route params가 한 번 바뀐다. 앞 화면과 같은 값이라 조회는 그대로다 */
    function RouterParamsCleanup() {
      useEffect(() => {
        router.setParams({ [ROUTER_NO_ANIMATION_PARAM]: undefined });
      }, []);
      return null;
    }

    it('화면을 연 직후 route params가 바뀌어도 기다리는 동안 렌더가 끝나고, 응답이 오면 본문과 입력창을 그린다', async () => {
      // Given
      const details = Promise.withResolvers<Awaited<ReturnType<HttpClient['get']>>>();
      const threads = Promise.withResolvers<Awaited<ReturnType<HttpClient['get']>>>();
      const httpClient = createHttpClientStub();
      httpClient.get.mockImplementation(
        respondByPath({
          'v1/auth/me': ok(createCurrentUserDto({ userId: USER_ID })),
          'v1/auth/preference': ok(createPreferenceDto()),
          [`v1/todos/${TODO_ID}/details`]: () => details.promise,
          [`v2/todos/${TODO_ID}/comments`]: () => threads.promise,
        }),
      );
      createRouteParamsFake({ todoId: String(TODO_ID), [ROUTER_NO_ANIMATION_PARAM]: 'true' });
      const di = createTestDi({ ports: { httpClient } });
      let pendingRenders = 0;
      di.queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'observerResultsUpdated') {
          return;
        }
        pendingRenders += 1;
        // 끝나지 않는 렌더는 act 안에서 동기로 돌아 응답이 끼어들 수 없다. 상한에서 끊어 실패로 드러낸다
        if (pendingRenders > PENDING_RENDER_LIMIT) {
          throw new Error('응답을 기다리는 동안 렌더가 끝나지 않습니다');
        }
      });

      // When
      await renderScreen(
        <>
          <TodoDetailRoute />
          <RouterParamsCleanup />
        </>,
        { di, withLocalDate: true, withOverlay: true },
      );

      // Then
      expect(pendingRenders).toBeLessThan(PENDING_RENDER_LIMIT);

      // When
      await act(async () => {
        details.resolve(ok(createDetailsDto()));
        threads.resolve(ok({ items: [], pagination: PAGINATION, anchor: null }));
      });

      // Then
      expect(await screen.findByTestId('todo-comment-count')).toHaveTextContent('1');
      expect(screen.getByTestId('todo-comment-composer')).toBeOnTheScreen();
    });
  });

  describe('불러오기 실패와 다시 시도', () => {
    const DETAILS_PATH = `v1/todos/${TODO_ID}/details`;
    const THREADS_PATH = `v2/todos/${TODO_ID}/comments`;

    /** 정한 path만 서버 장애로 실패시킨 채 연다. `outage.isDown`을 끄면 정상 응답을 준다 */
    async function renderScreenWithOutage(failingPath: string) {
      const outage = { isDown: true };
      const httpClient = createHttpClientStub();
      const respond = respondByPath({
        'v1/auth/me': ok(createCurrentUserDto({ userId: USER_ID })),
        'v1/auth/preference': ok(createPreferenceDto()),
        [DETAILS_PATH]: ok(createDetailsDto()),
        [THREADS_PATH]: ok({
          items: [
            {
              comment: COMMENT_DTO,
              previewReply: null,
              replySummary: { totalCount: 0, hiddenCount: 0, participantAuthors: [] },
            },
          ],
          pagination: PAGINATION,
          anchor: null,
        }),
      });
      httpClient.get.mockImplementation(async (path) => {
        if (outage.isDown && path === failingPath) {
          throw new ServerError(503);
        }
        return respond(path);
      });
      jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: String(TODO_ID) });
      await renderScreen(<TodoDetailRoute />, {
        di: createTestDi({ ports: { httpClient } }),
        withLocalDate: true,
        withOverlay: true,
      });
      const requestCount = (path: string) =>
        httpClient.get.mock.calls.filter(([calledPath]) => calledPath === path).length;

      return { outage, requestCount };
    }

    it('상세를 못 받아 칸 전체 오류가 뜬 뒤 서버가 돌아오면 다시 시도가 상세를 다시 받아 본문·댓글·입력창을 그린다', async () => {
      // Given
      const { outage, requestCount } = await renderScreenWithOutage(DETAILS_PATH);
      expect(await screen.findByText('문제가 생겼어요')).toBeOnTheScreen();
      const requestsBeforeRetry = requestCount(DETAILS_PATH);
      outage.isDown = false;

      // When
      await fireEvent.press(screen.getByTestId('query-error-retry'));

      // Then
      expect(await screen.findByText('오늘도 화이팅!')).toBeOnTheScreen();
      expect(screen.getByText('운동하기')).toBeOnTheScreen();
      expect(screen.getByTestId('todo-comment-composer')).toBeOnTheScreen();
      expect(requestCount(DETAILS_PATH)).toBeGreaterThan(requestsBeforeRetry);
    });

    it('댓글만 못 받으면 본문과 입력창은 남고, 다시 시도가 댓글을 다시 받아 목록을 그린다', async () => {
      // Given
      const { outage, requestCount } = await renderScreenWithOutage(THREADS_PATH);
      expect(await screen.findByText('댓글을 불러오지 못했어요')).toBeOnTheScreen();
      expect(screen.getByText('운동하기')).toBeOnTheScreen();
      expect(screen.getByTestId('todo-comment-composer')).toBeOnTheScreen();
      const requestsBeforeRetry = requestCount(THREADS_PATH);
      outage.isDown = false;

      // When
      await fireEvent.press(screen.getByTestId('query-error-retry'));

      // Then
      expect(await screen.findByText('오늘도 화이팅!')).toBeOnTheScreen();
      expect(screen.getByTestId('todo-comment-composer')).toBeOnTheScreen();
      expect(requestCount(THREADS_PATH)).toBe(requestsBeforeRetry + 1);
    });
  });

  describe('댓글 정렬', () => {
    const POPULAR_COMMENT_ID = 'ckcomment0002';

    // 정렬 메뉴는 누른 자리를 재야 열린다
    setupViewMeasurePerTest({ measure: [0, 0, 32, 24, 300, 200] });

    function toThreadItem(comment: typeof COMMENT_DTO) {
      return {
        comment,
        previewReply: null,
        replySummary: { totalCount: 0, hiddenCount: 0, participantAuthors: [] },
      };
    }

    it('인기순으로 바꾸면 새 정렬을 미리 받은 뒤 보던 목록을 다시 마운트하지 않고 바꾼다', async () => {
      // Given
      const popularComment = { ...COMMENT_DTO, id: POPULAR_COMMENT_ID, content: '하트 많은 댓글' };
      const httpClient = createHttpClientStub();
      const respond = respondByPath({
        'v1/auth/me': ok(createCurrentUserDto({ userId: USER_ID })),
        'v1/auth/preference': ok(createPreferenceDto()),
        [`v1/todos/${TODO_ID}/details`]: ok(createDetailsDto()),
      });
      httpClient.get.mockImplementation(async (path, config) => {
        if (path !== `v2/todos/${TODO_ID}/comments`) {
          return respond(path);
        }
        const isPopular = config?.params?.sort === 'POPULAR';
        return ok({
          items: isPopular
            ? [toThreadItem(popularComment), toThreadItem(COMMENT_DTO)]
            : [toThreadItem(COMMENT_DTO), toThreadItem(popularComment)],
          pagination: PAGINATION,
          anchor: null,
        });
      });
      createRouteParamsFake({ todoId: String(TODO_ID) });
      await renderScreen(<TodoDetailRoute />, {
        di: createTestDi({ ports: { httpClient } }),
        withLocalDate: true,
        withOverlay: true,
      });
      const shownRow = await screen.findByTestId(`todo-comment-thread-${COMMENT_ID}`);

      // When
      await fireEvent.press(screen.getByRole('button', { name: '댓글 정렬 기준, 최신순' }));
      // 메뉴 항목은 그려진 자리를 재야 눌린다
      const popularItem = await screen.findByRole('menuitem', { name: '인기순' });
      await layoutOpenMenu({ x: 0, y: 240, width: 200, height: 44 });
      await fireEvent.press(popularItem);

      // Then
      expect(
        await screen.findByRole('button', { name: '댓글 정렬 기준, 인기순' }),
      ).toBeOnTheScreen();
      expect(httpClient.get).toHaveBeenCalledWith(`v2/todos/${TODO_ID}/comments`, {
        params: expect.objectContaining({ sort: 'POPULAR' }),
        signal: expect.anything(),
      });
      expect(screen.queryByTestId('todo-comment-thread-list-loading')).toBeNull();
      expect(screen.getByTestId(`todo-comment-thread-${COMMENT_ID}`)).toBe(shownRow);
    });
  });

  describe('할 일 상세와 차단', () => {
    it('보던 할 일의 주인을 차단하면 다시 받아 본문 대신 볼 수 없음 안내를 보인다', async () => {
      // Given
      const { httpClient, queryClient } = await renderTodoDetail({ details: FRIEND_DETAILS });
      const respond = httpClient.get.getMockImplementation();
      httpClient.get.mockImplementation(async (path, config) => {
        if (path === `v1/todos/${TODO_ID}/details`) {
          return fail(createApiError(ErrorCode.TODO_0801, { message: '없음' }));
        }
        if (respond == null) {
          throw new Error('응답을 정하지 않았습니다');
        }
        return respond(path, config);
      });

      // When
      await act(async () => {
        await invalidateAfterBlockChange(queryClient);
      });

      // Then
      expect(await screen.findByTestId('todo-unavailable')).toBeOnTheScreen();
    });
  });

  describe('할 일 상세 체크', () => {
    const PRIVATE_TODO = { visibility: 'PRIVATE' as const };

    it('내 할 일은 누르면 응답 전에 바로 체크되고 기존 토글 요청과 이벤트를 쓴다', async () => {
      // Given
      const analytics = createAnalyticsStub();
      const { httpClient } = await renderTodoDetail({
        details: { todo: createTodoDto({ id: TODO_ID, ...PRIVATE_TODO }) },
        analytics,
      });
      const pending = createPendingResponse(
        ok({
          message: '완료',
          todo: createTodoDto({ id: TODO_ID, ...PRIVATE_TODO, completed: true }),
        }),
      );
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await fireEvent.press(await screen.findByTestId('todo-detail-checkbox'));

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-detail-checkbox')).toBeChecked());
      expect(httpClient.patch).toHaveBeenCalledWith(`v1/todos/${TODO_ID}/complete`, {
        completed: true,
      });

      // When
      pending.settle();

      // Then
      await waitFor(() =>
        expect(analytics.events).toContainEqual([
          'todo_completed',
          {
            todo_id: TODO_ID,
            is_completed: true,
          },
        ]),
      );
    });

    it('서버가 거절하면 체크가 되돌아간다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail({
        details: { todo: createTodoDto({ id: TODO_ID, ...PRIVATE_TODO }) },
      });
      httpClient.patch.mockResolvedValue(fail(createApiError('SYS_0002', { message: '거절' })));

      // When
      await fireEvent.press(await screen.findByTestId('todo-detail-checkbox'));

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByTestId('todo-detail-checkbox')).not.toBeChecked());
    });

    it('내 하위 할 일도 눌러 체크한다', async () => {
      // Given
      const item = createTodoItemResponseDto({ id: 7, title: '스트레칭' });
      const todo = createTodoDto({
        id: TODO_ID,
        ...PRIVATE_TODO,
        items: [item],
        itemStats: { total: 1, completed: 0 },
      });
      const { httpClient } = await renderTodoDetail({ details: { todo } });
      const pending = createPendingResponse(ok({ message: '수정', todo }));
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await fireEvent.press(await screen.findByTestId('todo-detail-sub-todo-checkbox-7'));

      // Then
      expect(httpClient.patch).toHaveBeenCalledWith(`v1/todos/${TODO_ID}/items/7`, {
        completed: true,
      });
      pending.settle();
    });

    it('목록에서 막 더해 응답을 기다리는 하위 할 일은 체크할 수 없어 임시 id로 요청을 보내지 않는다', async () => {
      // Given
      const todo = createTodoDto({ id: TODO_ID, ...PRIVATE_TODO });
      const { httpClient, queryClient } = await renderTodoDetail({ details: { todo } });
      await act(async () => {
        updateCachedTodo(
          queryClient,
          { date: createDateKey(todo.startDate), todoId: TODO_ID },
          (cached) =>
            TodoPolicy.withSubTodoAdded(cached, {
              id: -1,
              title: '스트레칭',
              completed: false,
            }),
        );
      });

      // When
      await fireEvent.press(await screen.findByTestId('todo-detail-sub-todo-checkbox--1'));

      // Then
      expect(screen.getByTestId('todo-detail-sub-todo-checkbox--1')).toBeDisabled();
      expect(httpClient.patch).not.toHaveBeenCalled();
    });

    it('친구 하위 할 일은 읽기 전용이다', async () => {
      // Given
      const item = createTodoItemResponseDto({ id: 7, title: '스트레칭' });
      const todo = createTodoDto({
        id: TODO_ID,
        items: [item],
        itemStats: { total: 1, completed: 0 },
      });

      // When
      await renderTodoDetail({ details: { ...FRIEND_DETAILS, todo } });

      // Then
      expect(await screen.findByTestId('todo-detail-sub-todo-checkbox-7')).toBeDisabled();
    });
  });

  describe('할 일 상세 고마움 현황', () => {
    const THANKS_PREVIEW_DTO = nudgeThanksPreviewResponseSchema.parse({
      todoId: TODO_ID,
      throughNudgeId: 7,
      recipients: [{ id: FRIEND_ID, userTag: 'FRIEND01', name: '안드친구', profileImage: null }],
      totalRecipients: 1,
      nextCursor: null,
      hasNext: false,
      thankedRecipientCount: 0,
      lastThankedAt: null,
    });

    it('완료를 저장하는 동안에는 고마움 현황을 묻지 않고, 저장이 끝나면 받아 콕 찔러준 친구 카드를 보인다', async () => {
      // Given
      const server = { completed: false };
      const { httpClient } = await renderTodoDetail({
        details: () => ({
          todo: createTodoDto({ id: TODO_ID, visibility: 'PUBLIC', completed: server.completed }),
          permissions: { ...OWNER_PERMISSIONS, canThank: server.completed },
        }),
        thanksPreview: async () => ok(THANKS_PREVIEW_DTO),
      });
      const completion = createPendingResponse(
        ok({ message: '완료', todo: createTodoDto({ id: TODO_ID, completed: true }) }),
      );
      httpClient.patch.mockImplementation(async () => {
        server.completed = true;
        return completion.response;
      });

      // When
      await fireEvent.press(await screen.findByTestId('todo-detail-checkbox'));

      // Then
      await waitFor(() => expect(screen.getByTestId('todo-detail-checkbox')).toBeChecked());
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      expect(httpClient.get).not.toHaveBeenCalledWith(THANKS_PREVIEW_PATH, expect.anything());

      // When
      completion.settle();

      // Then
      expect(await screen.findByText('콕 찔러준 친구 1명')).toBeOnTheScreen();
      expect(httpClient.get).toHaveBeenCalledWith(THANKS_PREVIEW_PATH, expect.anything());
    });

    it('서버 장애는 같은 자리에 다시 시도를 보이고 누르면 다시 받아 카드를 보인다', async () => {
      // Given
      let attempts = 0;
      await renderTodoDetail({
        details: {
          todo: createTodoDto({ id: TODO_ID, visibility: 'PUBLIC', completed: true }),
          permissions: { ...OWNER_PERMISSIONS, canThank: true },
        },
        thanksPreview: async () => {
          attempts += 1;
          if (attempts === 1) {
            throw new ServerError(503);
          }
          return ok(THANKS_PREVIEW_DTO);
        },
      });
      expect(await screen.findByText('고마움 현황을 불러오지 못했어요')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByTestId('thanks-summary-retry'));

      // Then
      expect(await screen.findByText('콕 찔러준 친구 1명')).toBeOnTheScreen();
    });
  });

  describe('댓글 삭제', () => {
    async function confirmDeleteWhileRequestIsOpen() {
      const { httpClient } = await renderTodoDetail();
      const removal = Promise.withResolvers<Awaited<ReturnType<HttpClient['delete']>>>();
      httpClient.delete.mockReturnValueOnce(removal.promise);
      // ⋯의 누름은 시트에서 하나를 골라야 끝난다. 여기서 기다리면 고를 수 없고, 고르는 `act` 안에서 함께 기다린다
      let openMenu: Promise<void> = Promise.resolve();
      await act(async () => {
        openMenu = fireEvent.press(screen.getByTestId(`todo-comment-more-${COMMENT_ID}`));
      });
      const deleteItem = await screen.findByTestId('todo-comment-delete');
      await act(async () => {
        await fireEvent.press(deleteItem);
        await openMenu;
      });
      await screen.findByText('댓글을 삭제할까요?');
      const confirm = screen.getAllByRole('button', { name: '삭제' }).at(-1);
      if (confirm == null) {
        throw new Error('확인 버튼이 없습니다');
      }
      await fireEvent.press(confirm);
      await act(deliverQueryNotifications);

      return { removal };
    }

    it('요청 중 행이 빠졌다가 실패하면 댓글을 되돌리고 확인 시트를 남긴다', async () => {
      // Given
      const { removal } = await confirmDeleteWhileRequestIsOpen();
      // 기기처럼 응답보다 낙관적 갱신이 먼저 그려져 행이 빠져도 확인 시트는 진행 중으로 남는다
      expect(screen.queryByText('오늘도 화이팅!')).toBeNull();
      expect(screen.getByText('댓글을 삭제할까요?')).toBeOnTheScreen();

      // When
      await act(async () => removal.reject(new NetworkError()));
      await act(deliverQueryNotifications);

      // Then
      expect(screen.getByText('오늘도 화이팅!')).toBeOnTheScreen();
      expect(screen.getByText('댓글을 삭제할까요?')).toBeOnTheScreen();
      expect(screen.getAllByRole('button', { name: '삭제' }).at(-1)).toBeEnabled();
      await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    });

    it('이미 지워진 댓글이면 지운 것과 같아 행을 뺀 채 확인 시트를 닫는다', async () => {
      // Given
      const { removal } = await confirmDeleteWhileRequestIsOpen();

      // When
      await act(async () =>
        removal.resolve(
          fail(
            createApiError(ErrorCode.TODO_0833, {
              message: '이미 삭제됨',
              status: HttpStatus.NOT_FOUND,
            }),
          ),
        ),
      );
      await act(deliverQueryNotifications);

      // Then
      expect(screen.queryByText('댓글을 삭제할까요?')).toBeNull();
      expect(screen.queryByText('오늘도 화이팅!')).toBeNull();
    });
  });

  describe('댓글 두 번 누르기', () => {
    // 하트가 날 길은 누른 자리와 단추의 자리를 재서 정한다
    setupViewMeasurePerTest({ measureInWindow: [0, 0, 320, 640] });

    const doubleTapBody = () =>
      act(async () =>
        fireGestureHandler(getByGestureTestId(`todo-comment-double-tap-${COMMENT_ID}`), [
          { state: State.BEGAN, x: 40, y: 10 },
          { state: State.ACTIVE, x: 40, y: 10 },
          { state: State.END, x: 40, y: 10 },
        ]),
      );

    it('좋아요를 켜고, 이미 켠 글을 다시 두 번 눌러도 끄거나 또 보내지 않는다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      httpClient.put.mockResolvedValue(ok({ commentId: COMMENT_ID, isLiked: true, likeCount: 1 }));
      const heart = () => screen.getByTestId(`todo-comment-like-${COMMENT_ID}`);

      // When
      await doubleTapBody();
      await waitFor(() => expect(heart()).toBeSelected());
      await doubleTapBody();

      // Then
      expect(heart()).toBeSelected();
      expect(httpClient.put).toHaveBeenCalledTimes(1);
      expect(httpClient.delete).not.toHaveBeenCalled();
    });

    it('하트는 화면에 하나만 날고, 나는 동안 앱을 벗어나면 캔버스가 바로 없어진다', async () => {
      // Given
      const appLifecycle = createAppLifecycleGatewayStub();
      const { httpClient } = await renderTodoDetail({ appLifecycle });
      httpClient.put.mockResolvedValue(ok({ commentId: COMMENT_ID, isLiked: true, likeCount: 1 }));

      // When
      await doubleTapBody();
      await doubleTapBody();

      // Then
      expect(await screen.findAllByTestId('todo-comment-heart-flight', HIDDEN)).toHaveLength(1);

      // When
      await act(async () => appLifecycle.emit('background'));

      // Then
      expect(screen.queryByTestId('todo-comment-heart-flight', HIDDEN)).toBeNull();
    });
  });

  describe('댓글 하트 연타', () => {
    function createLikeResponse(isLiked: boolean, likeCount: number) {
      return createPendingResponse(ok({ commentId: COMMENT_ID, isLiked, likeCount }));
    }

    it('앞 응답이 뒤에 누른 하트를 덮지 않고 마지막 응답만 서버 수로 보인다', async () => {
      // Given
      const { httpClient } = await renderTodoDetail();
      const firstLike = createLikeResponse(true, 1);
      const unlike = createLikeResponse(false, 0);
      // 그사이 다른 사람도 눌러 마지막 응답의 수는 2다
      const secondLike = createLikeResponse(true, 2);
      httpClient.put
        .mockReturnValueOnce(firstLike.response)
        .mockReturnValueOnce(secondLike.response);
      httpClient.delete.mockReturnValueOnce(unlike.response);
      const heart = () => screen.getByTestId(`todo-comment-like-${COMMENT_ID}`);
      await fireEvent.press(heart());
      await waitFor(() => expect(heart()).toBeSelected());
      await fireEvent.press(heart());
      await waitFor(() => expect(heart()).not.toBeSelected());
      await fireEvent.press(heart());
      await waitFor(() => expect(heart()).toBeSelected());

      // When
      firstLike.settle();
      await waitFor(() => expect(httpClient.delete).toHaveBeenCalledTimes(1));
      unlike.settle();
      await waitFor(() => expect(httpClient.put).toHaveBeenCalledTimes(2));

      // Then
      expect(heart()).toBeSelected();
      expect(within(heart()).getByText('1')).toBeOnTheScreen();

      // When
      secondLike.settle();

      // Then
      await waitFor(() => expect(within(heart()).getByText('2')).toBeOnTheScreen());
      expect(heart()).toBeSelected();
    });
  });
});
