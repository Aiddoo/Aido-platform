import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { TODO_LIMITS } from '@aido/api/vocabulary';
import { fail, ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import {
  createCurrentUserDto,
  createUser,
} from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createTodoCategoryListDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import {
  createTodoApiError,
  createTodoDto,
  createTodoItemResponseDto,
  createTodoListResponseDto,
} from '@src/features/planning/todo/__tests__/todo.fixtures';
import { countGetRequests } from '@src/features/planning/todo/__tests__/todo.test-utils';
import { NetworkError } from '@src/shared/errors';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPushNotificationGatewayStub,
  createSpeechRecognizerStub,
  createTestDi,
  createTestQueryClient,
  respondByPath,
  setupFakeTimersPerTest,
  getTrackedEvents,
} from '@src/testing/core';
import { layoutSheetRoute } from '@src/testing/layout';
import { dismissTopSheetByUser } from '@src/testing/mocks/react-native-true-sheet-reanimated';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TextInput } from 'react-native';

import TodoCreateSheetScreen from '../../../../../app/(app)/todo/new';

// 시트 전환과 같은 동작의 연타 방지가 모두 끝난 뒤 다음 입력을 보낸다.
function advancePastSheetTransition() {
  return act(() => jest.advanceTimersByTimeAsync(1000));
}

const PLACEHOLDER = '무엇을 하고 싶나요?';
const TODAY = '2026-10-27';
const MORE_OPTIONS = '더 보기';

interface CreateRouteOptions {
  routeParams?: Record<string, string>;
  /** 메뉴를 연 날의 할 일 목록. "하나 더 만들기"가 여기서 가져온다 */
  todos?: ReturnType<typeof createTodoDto>[];
}

async function renderCreateRoute({ routeParams = {}, todos = [] }: CreateRouteOptions = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(
    respondByPath({
      'v1/todo-categories': ok(createTodoCategoryListDto()),
      'v1/auth/me': ok(createCurrentUserDto()),
      'v1/entitlements': ok(createEntitlementSnapshotDto()),
      'v1/auth/preference': ok(createPreferenceDto()),
      'v1/todos': ok(createTodoListResponseDto({ items: todos })),
    }),
  );
  httpClient.post.mockResolvedValue(ok({ message: 'ok', todo: createTodoDto({ id: 9 }) }));
  // 아직 알림 권한을 묻지 않은 기기
  const pushNotification = createPushNotificationGatewayStub({
    getPermission: jest.fn(async () => ({
      status: 'undetermined' as const,
      canAskAgain: true,
      iosStatus: null,
    })),
  });
  const analytics = createAnalyticsStub();
  const speechRecognizer = createSpeechRecognizerStub();
  const queryClient = createTestQueryClient();
  // 앱 안에서는 내 정보가 이미 있다. 쓰다 닫은 초안을 계정마다 따로 둔다
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: createCurrentUserDto().userId }));

  const di = createTestDi({
    ports: { httpClient, pushNotification, analytics, speechRecognizer, queryClient },
  });
  await openCreateRoute(di, routeParams);

  return { di, httpClient, pushNotification, analytics, speechRecognizer };
}

/** 닫았다 다시 여는 흐름은 같은 DI(기기 저장소·서버)로 한 번 더 연다 */
async function openCreateRoute(
  di: ReturnType<typeof createTestDi>,
  routeParams: Record<string, string> = {},
) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ date: TODAY, ...routeParams });

  await renderScreen(<TodoCreateSheetScreen />, { withLocalDate: true, di });
  await layoutSheetRoute();
  await screen.findByPlaceholderText(PLACEHOLDER);
  // 카테고리 칩이 이름을 받은 뒤 고른다
  await screen.findByText('기본');
}

async function typeTitle(title: string) {
  await fireEvent.changeText(screen.getByPlaceholderText(PLACEHOLDER), title);
}

async function save() {
  await fireEvent.press(screen.getByTestId('todo-add-submit'));
}

async function press(text: string) {
  await userEvent.press(await screen.findByText(text));
}

async function openPicker(chipLabel: string) {
  await userEvent.press(await screen.findByRole('button', { name: chipLabel }));
}

/** 칩 줄 옆의 "더 보기"에서 덜 쓰는 값을 고른다 */
async function openMoreOption(optionLabel: string) {
  await openPicker(MORE_OPTIONS);
  await press(optionLabel);
}

describe('TodoCreateSheetScreen', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 9, 27, 9), advanceTimers: true });

  it('제목만 적으면 앞뒤 공백을 빼고 고른 날짜의 공개 종일 할 일을 첫 카테고리에 한 번 만든다', async () => {
    // Given
    const { httpClient, analytics } = await renderCreateRoute();
    await typeTitle('  우유 사기  ');

    // When
    await save();
    await advancePastSheetTransition();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post).toHaveBeenCalledWith('v1/todos', {
      title: '우유 사기',
      categoryId: 1,
      startDate: TODAY,
      isAllDay: true,
      priority: 'NONE',
      reminderMinutes: null,
      visibility: 'PUBLIC',
    });
    expect(getTrackedEvents(analytics, 'todo_created')).toHaveLength(1);
  });

  it('제목이 비어 있으면 저장 대신 받아쓰기 버튼이 보이고, 쓰기 시작하면 저장으로 바뀐다', async () => {
    // Given
    await renderCreateRoute();
    await typeTitle('   ');
    expect(screen.queryByTestId('todo-add-submit')).toBeNull();
    expect(screen.getByTestId('todo-add-dictation')).toBeEnabled();

    // When
    await typeTitle('우유');

    // Then
    expect(screen.getByTestId('todo-add-submit')).toBeEnabled();
    expect(screen.queryByTestId('todo-add-dictation')).toBeNull();
  });

  it('받아쓰는 동안에는 글자가 차도 멈출 수 있고, 다 받아쓰면 AI 없이 날짜와 시각까지 읽어 저장한다', async () => {
    // Given
    const { httpClient, speechRecognizer } = await renderCreateRoute();
    await fireEvent.press(screen.getByTestId('todo-add-dictation'));
    await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // When
    await act(async () =>
      speechRecognizer.emit({
        type: 'result',
        transcript: '내일 3시 회의',
        isFinal: true,
        segments: [],
      }),
    );

    // Then
    expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue('내일 3시 회의');
    expect(screen.getByRole('button', { name: '말로 입력 멈추기' })).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByTestId('todo-add-dictation'));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    expect(screen.queryByTestId('todo-add-dictation')).toBeNull();
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post).toHaveBeenCalledWith(
      'v1/todos',
      expect.objectContaining({
        title: '회의',
        startDate: '2026-10-28',
        scheduledTime: '15:00',
      }),
    );
  });

  describe('말한 글을 채워 열 때', () => {
    it('직접 쓴 것처럼 날짜와 시각을 읽어 칩으로 보이고 그대로 저장한다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute({ routeParams: { title: '내일 3시 회의' } });
      expect(screen.getByRole('button', { name: '내일' })).toBeOnTheScreen();

      // When
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
        title: '회의',
        startDate: '2026-10-28',
        scheduledTime: '15:00',
      });
    });

    it('제목 한도를 넘는 말도 자르지 않고 채우고, 줄일 때까지 저장을 막는다', async () => {
      // Given
      const longSpeech = '가'.repeat(TODO_LIMITS.TITLE_MAX_LENGTH + 1);

      // When
      await renderCreateRoute({ routeParams: { title: longSpeech } });

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue(longSpeech);
      await waitFor(() => expect(screen.getByTestId('todo-add-submit')).toBeDisabled());
    });
  });

  it('말로 추가하는 옛 주소로 열면 창을 띄우지 않고 보던 날짜의 할 일 화면으로 돌아가 듣게 한다', async () => {
    // Given
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: TODAY, startVoice: '1' });

    // When
    await renderScreen(<TodoCreateSheetScreen />, { withLocalDate: true });

    // Then
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledTimes(1));
    expect(router.dismissTo).toHaveBeenCalledWith(
      { pathname: '/feed', params: { action: 'add-voice-todo', date: TODAY } },
      undefined,
    );
    expect(screen.queryByPlaceholderText(PLACEHOLDER)).toBeNull();
  });

  it('날짜를 내일로 고르고 시간을 정하면 그 날짜와 시각으로 보내고, 시간을 정할 때 알림 권한을 묻는다', async () => {
    // Given
    const { httpClient, pushNotification } = await renderCreateRoute();
    await typeTitle('병원 가기');

    // When
    await openPicker('오늘');
    await press('내일');
    await openMoreOption('시간 및 알림');
    await press('오전 9:00');
    await press('확인');
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
      title: '병원 가기',
      startDate: '2026-10-28',
      scheduledTime: '09:00',
      isAllDay: false,
    });
    expect(pushNotification.requestPermission).toHaveBeenCalledTimes(1);
  });

  it('시간 칩에서 알림 한 건을 지워도 할 일 시각은 유지하고 남은 알림만 전송한다', async () => {
    // Given
    const { httpClient, analytics } = await renderCreateRoute();
    await typeTitle('간식 준비');
    await openMoreOption('시간 및 알림');
    await press('오전 9:00');
    await press('확인');

    // When
    await openPicker('오전 9:00, 알림 2개');
    await press('직접 고르기');
    await userEvent.press(await screen.findByLabelText(/8:00.*알림 삭제$/));
    await press('확인');
    await press('확인');
    expect(await screen.findByRole('button', { name: '오전 9:00, 알림 1개' })).toBeOnTheScreen();
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
      scheduledTime: '09:00',
      isAllDay: false,
      reminderMinutes: [10],
    });
    expect(getTrackedEvents(analytics, 'todo_created')).toEqual([
      {
        source: 'manual',
        creation_entry: 'manual',
        is_recurring: false,
        has_scheduled_time: true,
        is_all_day: false,
        visibility: 'PUBLIC',
        priority: 'NONE',
        reminder_mode: 'custom',
        reminder_count: 1,
        sub_todo_count: 0,
        has_title_schedule: false,
        is_copy: false,
      },
    ]);
  });

  it('반복을 매일 계속으로 고르면 반복 규칙을 실어 보낸다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();
    httpClient.post.mockResolvedValue(fail(createTodoApiError()));
    await typeTitle('물 마시기');

    // When
    await openMoreOption('반복');
    await press('매일');
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
      title: '물 마시기',
      startDate: TODAY,
      repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
    });
  });

  it('달력에서 날짜를 누르면 확인 없이 정해지고, 저장하기 전에는 보내지 않는다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();
    await typeTitle('병원 가기');
    await openPicker('오늘');

    // When
    await userEvent.press(await screen.findByRole('button', { name: /10월 30일/ }));
    await advancePastSheetTransition();

    // Then
    expect(httpClient.post).not.toHaveBeenCalled();

    // When
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({ startDate: '2026-10-30' });
  });

  it('카테고리 고르기 시트에서 고른 카테고리와 나만 보기로 바꾼 공개 범위를 보낸다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();
    await typeTitle('보고서 쓰기');

    // When
    await openPicker('기본');
    await fireEvent.press(await screen.findByTestId('category-select-option-2'));
    await openPicker('공개');
    await save();

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
      title: '보고서 쓰기',
      categoryId: 2,
      visibility: 'PRIVATE',
    });
  });

  describe('고르기를 다녀온 뒤', () => {
    it.each([
      { path: '고르지 않고 닫아도', leave: () => userEvent.press(screen.getByLabelText('닫기')) },
      { path: '날짜를 골라도', leave: () => press('내일') },
    ])('$path 쓰던 제목이 그대로이고 제목 칸으로 커서가 돌아온다', async ({ leave }) => {
      // Given
      await renderCreateRoute();
      await typeTitle('병원 가기');
      await openPicker('오늘');
      const focus = jest.spyOn(TextInput.prototype, 'focus');
      focus.mockClear();

      // When
      await leave();
      await advancePastSheetTransition();

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue('병원 가기');
      expect(focus.mock.contexts.at(-1)).toMatchObject({ props: { placeholder: PLACEHOLDER } });
    });
  });

  describe('저장 실패', () => {
    it.each([
      {
        reason: '연결이 끊기면',
        respond: async () => {
          throw new NetworkError();
        },
      },
      {
        reason: '카테고리가 가득 차면',
        respond: async () => fail(createTodoApiError({ code: ErrorCode.TODO_0811 })),
      },
      {
        reason: '고른 카테고리가 지워졌으면',
        respond: async () => fail(createTodoApiError({ code: ErrorCode.TODO_CATEGORY_0851 })),
      },
    ])('$reason 쓰던 제목과 고른 날짜가 남아 그대로 다시 보낸다', async ({ respond }) => {
      // Given
      const { httpClient } = await renderCreateRoute();
      httpClient.post.mockImplementation(respond);
      await typeTitle('병원 가기');
      await openPicker('오늘');
      await press('내일');

      // When
      await save();
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      await advancePastSheetTransition();

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue('병원 가기');
      expect(screen.getByRole('button', { name: '내일' })).toBeOnTheScreen();

      // When
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
      expect(httpClient.post.mock.calls[1]).toEqual(httpClient.post.mock.calls[0]);
    });

    it('반복 한도에 걸리면 쓰던 제목과 고른 반복이 남는다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute();
      httpClient.post.mockResolvedValue(
        fail(createTodoApiError({ code: ErrorCode.TODO_0842, details: { limit: 30 } })),
      );
      await typeTitle('물 마시기');
      await openMoreOption('반복');
      await press('매일');

      // When
      await save();
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      await advancePastSheetTransition();

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue('물 마시기');
      expect(screen.getByRole('button', { name: /매일/ })).toBeOnTheScreen();
    });

    it('서버가 반복을 거절하면 고른 값으로 다시 열고 반복을 끈 뒤 같은 제목으로 저장할 수 있다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute();
      httpClient.post.mockResolvedValueOnce(
        fail(createTodoApiError({ code: ErrorCode.TODO_0843, status: 400 })),
      );
      await typeTitle('물 마시기');
      await openMoreOption('반복');
      await press('매일');

      // When
      await save();
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));

      // Then
      expect(await screen.findByRole('radio', { name: '매일' })).toBeChecked();
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveDisplayValue('물 마시기');

      // When
      await press('반복 안 함');
      await advancePastSheetTransition();
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
      expect(httpClient.post).toHaveBeenLastCalledWith(
        'v1/todos',
        expect.objectContaining({ title: '물 마시기', startDate: TODAY }),
      );
      expect(httpClient.post.mock.calls[1]?.[1]).not.toHaveProperty('repeat');
    });
  });

  describe('하위 할 일', () => {
    it('더 보기에서 하위 할 일을 고르면 새 칸에 커서를 한 번만 둔다', async () => {
      // Given
      await renderCreateRoute();
      // 창을 열 때 제목 칸에 두는 첫 커서는 세지 않는다
      await advancePastSheetTransition();
      const focus = jest.spyOn(TextInput.prototype, 'focus');
      focus.mockClear();

      // When
      await openMoreOption('하위 할 일');
      await advancePastSheetTransition();

      // Then
      const focusedTestIds = focus.mock.contexts.map((input) => input.props.testID);
      expect(focusedTestIds).toEqual(['todo-add-sub-todo-input-1']);
    });

    it('더 보기에서 하위 할 일을 골라 적으면 할 일과 함께 보내고, 여러 줄을 붙여 넣으면 줄마다 하나로 나눈다', async () => {
      // Given
      const { httpClient, analytics } = await renderCreateRoute();
      await typeTitle('장보기');

      // When
      await openMoreOption('하위 할 일');
      await fireEvent.changeText(await screen.findByTestId('todo-add-sub-todo-input-1'), '우유');
      await fireEvent.changeText(
        await screen.findByTestId('todo-add-sub-todo-input-2'),
        '계란\n\n두부',
      );
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
        title: '장보기',
        items: [{ title: '우유' }, { title: '계란' }, { title: '두부' }],
      });
      expect(getTrackedEvents(analytics, 'todo_created')).toMatchObject([{ sub_todo_count: 3 }]);
    });
  });

  describe('여러 줄 붙여넣기', () => {
    const LIST = '- 우유 사기\n- 내일 3시 치과\n';

    function respondWithBatch(httpClient: ReturnType<typeof createHttpClientStub>) {
      httpClient.post.mockResolvedValue(
        ok({
          todos: [
            createTodoDto({ id: 11, title: '우유 사기', startDate: TODAY }),
            createTodoDto({ id: 12, title: '치과', startDate: '2026-10-28' }),
          ],
        }),
      );
    }

    it('나누겠다고 하면 고른 공개 범위와 날짜로 쓴 글 그대로 한 번에 만들고, 개수만 남기고 닫는다', async () => {
      // Given
      const { di, httpClient, analytics } = await renderCreateRoute();
      respondWithBatch(httpClient);
      await openPicker('공개');

      // When
      await typeTitle(LIST);
      expect(await screen.findByText('할 일 2개로 만들까요?')).toBeOnTheScreen();
      await press('2개 만들기');

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      const line = {
        categoryId: 1,
        priority: 'NONE',
        reminderMinutes: null,
        visibility: 'PRIVATE',
      };
      expect(httpClient.post).toHaveBeenCalledWith('v1/todos/batch', {
        requestId: expect.any(String),
        todos: [
          { ...line, title: '우유 사기', startDate: TODAY, isAllDay: true },
          { ...line, title: '내일 3시 치과', startDate: TODAY, isAllDay: true },
        ],
      });
      expect((await screen.findAllByText('할 일 2개를 추가했어요')).length).toBeGreaterThan(0);
      expect(di.todoHighlightStore.getSnapshot()).toBe(11);
      expect(screen.queryByText('쓰던 할 일을 닫았어요')).toBeNull();
      expect(getTrackedEvents(analytics, 'todo_batch_created')).toEqual([{ todo_count: 2 }]);
      expect(getTrackedEvents(analytics, 'todo_created')).toMatchObject([
        { has_title_schedule: false },
        { has_title_schedule: false },
      ]);

      // When
      // 시트가 내려가는 동안 저장을 눌러도 이어 붙인 제목으로 하나 더 만들지 않는다
      await save();
      await advancePastSheetTransition();

      // Then
      expect(httpClient.post).toHaveBeenCalledTimes(1);
    });

    it('하나로 넣기를 고르면 줄을 이은 제목이 남아 할 일 하나로 저장한다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute();
      await typeTitle('우유\n계란');

      // When
      await press('하나로 넣기');
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('우유 계란');
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post).toHaveBeenCalledWith(
        'v1/todos',
        expect.objectContaining({ title: '우유 계란' }),
      );
    });

    it('실패하면 글이 남고, 다시 누르거나 같은 글을 다시 붙여넣어도 같은 요청 id로 보낸다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute();
      httpClient.post.mockRejectedValue(new NetworkError());
      await typeTitle(LIST);
      await press('2개 만들기');
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      await advancePastSheetTransition();

      // When
      await press('2개 만들기');
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
      await advancePastSheetTransition();
      await press('하나로 넣기');
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe(
        '- 우유 사기 - 내일 3시 치과',
      );
      respondWithBatch(httpClient);
      await typeTitle(LIST);
      await press('2개 만들기');

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(3));
      const [first, second, third] = httpClient.post.mock.calls.map(([, body]) => body);
      expect(second).toEqual(first);
      expect(third).toEqual(first);
    });

    it('하위 할 일을 쓰던 창에서는 나누지 않고 한 줄 제목으로 넣는다', async () => {
      // Given
      await renderCreateRoute();
      await openMoreOption('하위 할 일');
      await fireEvent.changeText(await screen.findByTestId('todo-add-sub-todo-input-1'), '우유');

      // When
      await typeTitle('장보기\n주말');
      await advancePastSheetTransition();

      // Then
      expect(screen.queryByText('할 일 2개로 만들까요?')).toBeNull();
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('장보기 주말');
    });
  });

  describe('글로 쓴 날짜', () => {
    // 형광펜은 화면 읽기에서 숨긴 장식이다
    const HIDDEN = { includeHiddenElements: true };

    it('제목에 쓴 날짜와 시각을 형광펜과 칩으로 보이고, 읽은 글을 뺀 제목으로 보낸다', async () => {
      // Given
      const { httpClient, analytics } = await renderCreateRoute();

      // When
      await typeTitle('내일 3시 회의');
      expect(await screen.findByRole('button', { name: '내일' })).toBeOnTheScreen();
      expect(screen.getByTestId('text-highlighter', HIDDEN)).toHaveTextContent('내일 3시 회의');
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
        title: '회의',
        startDate: '2026-10-28',
        scheduledTime: '15:00',
        isAllDay: false,
      });
      expect(getTrackedEvents(analytics, 'todo_created')).toMatchObject([
        { has_title_schedule: true },
      ]);
    });

    it('날짜를 칩으로 직접 고르면 형광펜을 지우고 고른 날짜로 보내며, 제목의 날짜 글은 그대로 둔다', async () => {
      // Given
      const { httpClient } = await renderCreateRoute();
      await typeTitle('내일 회의');

      // When
      await openPicker('내일');
      await press('오늘');
      expect(screen.queryByTestId('text-highlighter', HIDDEN)).toBeNull();
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({
        title: '내일 회의',
        startDate: TODAY,
      });
    });
  });

  describe('하나 더 만들기', () => {
    it('고른 할 일의 내용을 채워 열고, 지난 날짜는 오늘로 옮겨 하위 할 일 제목과 함께 새로 만든다', async () => {
      // Given
      const { httpClient, analytics } = await renderCreateRoute({
        routeParams: { copyTodoId: '7' },
        todos: [
          createTodoDto({
            id: 7,
            title: '운동',
            startDate: '2026-10-20',
            scheduledTime: null,
            isAllDay: true,
            visibility: 'PRIVATE',
            priority: 'HIGH',
            completed: true,
            items: [createTodoItemResponseDto({ id: 1, title: '스트레칭', completed: true })],
          }),
        ],
      });
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('운동');
      expect(screen.getByTestId('todo-add-sub-todo-input-1').props.value).toBe('스트레칭');

      // When
      await save();

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post).toHaveBeenCalledWith('v1/todos', {
        title: '운동',
        categoryId: 1,
        startDate: TODAY,
        isAllDay: true,
        visibility: 'PRIVATE',
        priority: 'HIGH',
        reminderMinutes: null,
        items: [{ title: '스트레칭' }],
      });
      expect(getTrackedEvents(analytics, 'todo_created')).toMatchObject([{ is_copy: true }]);
    });
  });

  describe('이어 쓰기', () => {
    it('쓰다 닫으면 이어 쓸 수 있다고 알리고, 다시 열면 쓰던 제목이 돌아온다', async () => {
      // Given
      const { di } = await renderCreateRoute();
      await typeTitle('장보기');

      // When
      await act(async () => dismissTopSheetByUser());

      // Then
      expect(await screen.findByText('쓰던 할 일을 닫았어요')).toBeOnTheScreen();
      expect(screen.getByText('이어 쓰기')).toBeOnTheScreen();
      await screen.unmount();
      await openCreateRoute(di);
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('장보기');
    });

    it('아무것도 쓰지 않고 닫으면 알리지 않는다', async () => {
      // Given
      await renderCreateRoute();

      // When
      await act(async () => dismissTopSheetByUser());
      await advancePastSheetTransition();

      // Then
      expect(screen.queryByText('쓰던 할 일을 닫았어요')).toBeNull();
    });

    it('이어 쓴 할 일을 만들면 초안을 지워 다음에는 빈 창으로 연다', async () => {
      // Given
      const { di, httpClient } = await renderCreateRoute();
      await typeTitle('장보기');
      await act(async () => dismissTopSheetByUser());
      await screen.unmount();
      await openCreateRoute(di);

      // When
      await save();
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      await advancePastSheetTransition();
      await screen.unmount();
      await openCreateRoute(di);

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('');
    });

    it('"하나 더 만들기"로 연 창은 쓰던 초안을 꺼내지도 덮지도 않는다', async () => {
      // Given
      const { di } = await renderCreateRoute({
        todos: [createTodoDto({ id: 7, title: '운동', startDate: TODAY, isAllDay: true })],
      });
      await typeTitle('장보기');
      await act(async () => dismissTopSheetByUser());
      await screen.unmount();

      // When
      await openCreateRoute(di, { copyTodoId: '7' });
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('운동');
      await typeTitle('운동 30분');
      await act(async () => dismissTopSheetByUser());
      await screen.unmount();
      await openCreateRoute(di);

      // Then
      expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe('장보기');
    });
  });

  it('시트를 열 때 조회는 카테고리·내 정보·설정을 한 번씩만 부른다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();

    // When
    await advancePastSheetTransition();

    // Then
    expect(countGetRequests(httpClient)).toEqual({
      'v1/todo-categories': 1,
      'v1/auth/me': 1,
      'v1/auth/preference': 1,
    });
  });
});
