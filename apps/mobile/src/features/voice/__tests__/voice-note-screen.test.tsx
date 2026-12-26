import { PLAN_CATALOG } from '@aido/api/vocabulary';
import '@src/shared/i18n/init';
import { fail, ok } from '@src/core/errors/result';
import {
  createEntitlementSnapshot,
  ENTITLEMENT_NOW,
} from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createAllSeenCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createTodoCategoryWithCount } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import { createTodoDto } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { toInstant } from '@src/shared/date/instant';
import { NetworkError } from '@src/shared/errors';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createAppLoggerStub,
  createMemoryKeyValueStorage,
  createPendingResponse,
  createTestDi,
  createTestQueryClient,
  createVoiceNoteStorageFake,
  stubWindowDimensions,
  createApiError,
  getTrackedEvents,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';

import VoiceNoteRoute from '../../../../app/(app)/voice-notes/[draftId]';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import { voiceNoteSchema } from '../domains/voice-note.model';
import { voicePlanSchema } from '../domains/voice-plan.model';
import {
  createSpokenVoiceNote,
  createVoiceNoteDigest,
  RELEASED_VOICE_NOTE_DRAFTS,
} from './voice-note.fixtures';
import { createVoiceNoteDigestDto } from './voice.fixtures';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';
let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

const planDraftWithTodo = createPlanReviewDraft(
  voicePlanSchema.parse({
    planId: DRAFT_ID,
    source: 'voice-note',
    omittedTodoCount: 0,
    actions: [
      {
        type: 'create-todo',
        actionId: 'todo-1',
        title: '운동',
        startDate: '2026-11-05',
        endDate: null,
        scheduledTime: null,
        repeat: null,
        visibility: null,
        items: [],
        categoryId: 1,
        duplicateOfTodoId: null,
      },
    ],
  }),
);

const emptyPlanDraft = createPlanReviewDraft(
  voicePlanSchema.parse({
    planId: DRAFT_ID,
    source: 'voice-note',
    omittedTodoCount: 0,
    actions: [],
  }),
);

async function renderVoiceNote(
  note: NonNullable<Parameters<typeof createSpokenVoiceNote>[0]>,
  { tab, isDigestReady }: { tab?: string; isDigestReady?: string } = {},
  entitlements = createEntitlementSnapshot(),
) {
  const { draftId = DRAFT_ID } = note;
  jest.mocked(useLocalSearchParams).mockReturnValue({ draftId, tab, isDigestReady });
  const httpClient = createHttpClientStub();
  httpClient.get.mockReturnValue(new Promise(() => undefined));
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  queryClient.setQueryData(ENTITLEMENT_QUERY_KEYS.snapshot(), entitlements);
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: [
      createTodoCategoryWithCount(),
      createTodoCategoryWithCount({ id: 2, name: '업무', sortOrder: 1 }),
    ],
  });
  queryClient.setQueryData(
    PREFERENCE_QUERY_KEYS.current(),
    createPreference({ timeFormat: 'TWELVE_HOUR' }),
  );
  const analytics = createAnalyticsStub();
  const voice = createVoiceNoteStorageFake();
  const di = createTestDi({
    ports: {
      httpClient,
      queryClient,
      analytics,
      syncStorage: createAllSeenCoachmarkStorage(ACCOUNT_ID).syncStorage,
      storage: createMemoryKeyValueStorage(),
      ...voice.ports,
      logger,
    },
  });
  di.voiceNoteDraftRepository.save(ACCOUNT_ID, createSpokenVoiceNote({ ...note, draftId }));

  const { unmount } = await renderScreen(<VoiceNoteRoute />, {
    di,
    withLocalDate: true,
    withOverlay: true,
  });

  const { draftStorage } = voice.ports;
  return { httpClient, di, unmount, queryClient, analytics, draftStorage };
}

function findPosts(httpClient: ReturnType<typeof createHttpClientStub>, path: string) {
  return httpClient.post.mock.calls.filter(([postPath]) => postPath === path);
}

function createPlanTodoAction(overrides: Record<string, unknown>) {
  return {
    type: 'create-todo',
    actionId: 'todo-1',
    title: '운동',
    startDate: '2026-11-05',
    endDate: null,
    scheduledTime: null,
    repeat: null,
    visibility: null,
    items: [],
    categoryId: null,
    duplicateOfTodoId: null,
    ...overrides,
  };
}

/** 운동(정하지 않음)·회의(업무)·장보기(정하지 않음). 정하지 않은 카드는 기본 카테고리로 묶인다 */
const planDraftWithThreeTodos = createPlanReviewDraft(
  voicePlanSchema.parse({
    planId: DRAFT_ID,
    source: 'voice-note',
    omittedTodoCount: 0,
    actions: [
      createPlanTodoAction({ actionId: 'todo-1', title: '운동' }),
      createPlanTodoAction({ actionId: 'todo-2', title: '회의', categoryId: 2 }),
      createPlanTodoAction({ actionId: 'todo-3', title: '장보기' }),
    ],
  }),
);

describe('VoiceNoteRoute', () => {
  describe('녹음 화면', () => {
    // 다른 타이머 안에서 건 0ms는 1ms 뒤로 밀린다. 정리하는 중을 그리자마자 내리면 실 그림의 해제가 등록보다 먼저 돈다
    afterEach(async () => {
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
    });
    // 화면을 떠난 뒤 오는 응답·동의 결과가 토스트를 띄워도 타이머가 테스트 밖에 남지 않게 한다
    setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

    it('정리 전에는 들은 글자와 정리하기, 쓰게 될 횟수를 보여 준다', async () => {
      // Given
      await renderVoiceNote({});

      // When
      const button = await screen.findByRole('button', { name: '정리하기' });

      // Then
      expect(button).toBeOnTheScreen();
      expect(screen.getByTestId('voice-note-digest-cost')).toHaveTextContent(
        '녹음 1번 사용 · 지금 3번 남음',
      );
    });

    it('프리미엄은 정리할 때 쓰는 횟수 문구를 숨긴다', async () => {
      // Given
      await renderVoiceNote({}, {}, createEntitlementSnapshot({ tier: 'PREMIUM' }));

      // When
      const button = await screen.findByRole('button', { name: '정리하기' });

      // Then
      expect(button).toBeOnTheScreen();
      expect(screen.queryByTestId('voice-note-digest-cost')).toBeNull();
    });

    it('정리에 실패하면 글자를 남기고 차감되지 않았을 때만 그렇게 말하며 다시 정리를 보인다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient } = await renderVoiceNote({});
      httpClient.post.mockResolvedValue(
        fail(createApiError('AI_1301', { message: '실패', details: { charged: false } })),
      );

      // When
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // Then
      expect(await screen.findByRole('button', { name: '다시 정리하기' })).toBeOnTheScreen();
      expect(screen.getByTestId('voice-note-digest-failure')).toHaveTextContent(
        /횟수는 차감되지 않았어요/,
      );
    });

    it('정리하는 동안 닫아도 이어져 답이 오면 녹음에 결과가 남는다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient, di, unmount } = await renderVoiceNote({});
      const digested = createPendingResponse(ok(createVoiceNoteDigestDto()));
      httpClient.post.mockReturnValue(digested.response);
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // When
      await user.press(await screen.findByTestId('voice-note-digesting-close'));
      await act(async () => unmount());
      await act(async () => digested.settle());

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.digest?.summary).toBe(
          '요약이에요',
        ),
      );
    });

    it('결과를 열어 보면 고양이가 다시 말하지 않게 알린 것으로 적는다', async () => {
      // When
      const { di } = await renderVoiceNote({
        digest: createVoiceNoteDigest(),
        isDigestAnnounced: false,
      });

      // Then
      await waitFor(() =>
        expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.isDigestAnnounced).toBe(
          true,
        ),
      );
    });

    it('답을 받지 못하면 실패라고 하지 않고 정리하는 중으로 남는다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient, di } = await renderVoiceNote({});
      httpClient.post.mockRejectedValue(new NetworkError());

      // When
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // Then
      expect(await screen.findByTestId('voice-note-digesting')).toBeOnTheScreen();
      expect(screen.queryByTestId('voice-note-digest-failure')).toBeNull();
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.digestRequest?.status).toBe(
        'sent',
      );
    });

    it('정리가 끝났다는 알림으로 열면 실패로 멈춘 녹음도 같은 키로 결과를 가져온다', async () => {
      // Given
      const digestRequest = {
        idempotencyKey: 'sent-key',
        status: 'failed',
        failure: 'ai',
      } as const;

      // When
      const { httpClient } = await renderVoiceNote({ digestRequest }, { isDigestReady: 'true' });

      // Then
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      expect(httpClient.post.mock.calls[0]?.[2]?.headers?.['Idempotency-Key']).toBe('sent-key');
    });

    it('무료로 정리하기에 길면 소용없는 다시 정리하기 대신 구독 화면을 보인다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient } = await renderVoiceNote({});
      httpClient.post.mockResolvedValue(fail(createApiError('AI_1312', { message: '너무 김' })));

      // When
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // Then
      expect(await screen.findByTestId('voice-note-digest-failure')).toHaveTextContent(
        /무료로 정리하기에 길어요/,
      );
      expect(screen.queryByTestId('voice-note-digest')).toBeNull();
      expect(screen.getByTestId('voice-note-premium')).toBeOnTheScreen();
    });

    it('무료로 정리하기에 긴 녹음은 보내 보기 전에 알리고 구독 화면을 보인다', async () => {
      // When
      const { httpClient } = await renderVoiceNote({ durationMs: 600_000 });

      // Then
      expect(await screen.findByTestId('voice-note-digest-failure')).toHaveTextContent(
        /무료로 정리하기에 길어요/,
      );
      expect(screen.getByTestId('voice-note-premium')).toBeOnTheScreen();
      expect(httpClient.post).not.toHaveBeenCalled();
    });

    it('이번 달 횟수를 다 썼으면 정리하기 대신 구독 화면을 보인다', async () => {
      // When
      await renderVoiceNote(
        {},
        {},
        createEntitlementSnapshot({ used: { VOICE_NOTE: PLAN_CATALOG.VOICE_NOTE.free } }),
      );

      // Then
      expect(await screen.findByTestId('voice-note-premium')).toBeOnTheScreen();
      expect(screen.getByTestId('voice-note-digest-cost')).toHaveTextContent(/다 썼어요/);
      expect(screen.queryByTestId('voice-note-digest')).toBeNull();
    });

    it('무료 길이에서 멈춘 녹음은 구독한 뒤 이어서 녹음할 수 있다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await renderVoiceNote(
        { durationMs: 180_000 },
        {},
        createEntitlementSnapshot({ tier: 'PREMIUM' }),
      );

      // When
      await user.press(await screen.findByTestId('voice-note-continue'));

      // Then
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/voice-notes/record',
        params: { draftId: DRAFT_ID },
      });
      expect(screen.getByTestId('voice-note-digest')).toBeOnTheScreen();
    });

    it('저장 공간이 없어 키를 남기지 못하면 보내지 않고 녹음 목록으로 이끈다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient, draftStorage } = await renderVoiceNote({});
      draftStorage.set.mockImplementation(() => {
        throw new Error('disk full');
      });
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // When
      await user.press(await screen.findByRole('button', { name: '녹음 보기' }));

      // Then
      expect(httpClient.post).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith('/voice-notes');
    });

    it('정리가 끝나면 결과로 바뀌고 할 일이 없으면 요약을 남겼다고 알린다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient } = await renderVoiceNote({});
      httpClient.post.mockResolvedValue(ok(createVoiceNoteDigestDto({ keyPoints: [] })));

      // When
      await user.press(await screen.findByRole('button', { name: '정리하기' }));

      // Then
      expect(await screen.findByText('요약이에요')).toBeOnTheScreen();
      expect(screen.getByTestId('voice-note-no-todos')).toHaveTextContent(
        /할 일로 나눌 내용은 없었어요/,
      );
    });

    it('공유하면 요약을 글로 내보내고 공유 창을 열지 못하면 복사한다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { di } = await renderVoiceNote({
        digest: createVoiceNoteDigest({ keyPoints: [] }),
        planDraft: emptyPlanDraft,
      });
      const text = '온보딩 개선 주간 회의\n온보딩 이탈을 줄이는 게 이번 주 목표예요.';

      // When
      await user.press(await screen.findByText('공유'));

      // Then
      await waitFor(() =>
        expect(di.systemShare.share).toHaveBeenCalledWith(
          expect.objectContaining({ message: text }),
        ),
      );
      expect(di.clipboard.copy).not.toHaveBeenCalled();

      // When
      jest.mocked(di.systemShare.share).mockRejectedValueOnce(new Error('share unavailable'));
      await act(() => jest.advanceTimersByTimeAsync(1_000));
      await user.press(screen.getByText('공유'));

      // Then
      await waitFor(() => expect(di.clipboard.copy).toHaveBeenCalledWith(text));
    });

    it('삭제를 확인하면 기기에서 지우고 화면을 닫는다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { di } = await renderVoiceNote({
        digest: createVoiceNoteDigest({ keyPoints: [] }),
        planDraft: emptyPlanDraft,
      });

      // When
      await user.press(await screen.findByText('이 녹음 삭제'));
      await screen.findByText('이 녹음을 삭제할까요?');
      await user.press(screen.getByRole('button', { name: '삭제' }));

      // Then
      await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)).toBeNull();
    });

    it('소리를 지운 녹음은 글자와 요약이 남고 다시 들을 수 없다고 알린다', async () => {
      // Given
      const digest = createVoiceNoteDigest({ summary: '남아 있는 요약', keyPoints: [] });

      // When
      await renderVoiceNote({ digest, planDraft: emptyPlanDraft, recordings: [] });

      // Then
      expect(await screen.findByText('남아 있는 요약')).toBeOnTheScreen();
      expect(screen.getByText('녹음 파일이 없어서 다시 들을 수 없어요')).toBeOnTheScreen();
    });

    it.each([
      { name: '정리 전 녹음', note: RELEASED_VOICE_NOTE_DRAFTS.undigested, text: '정리하기' },
      {
        name: '메모 카드만 나온 녹음',
        note: RELEASED_VOICE_NOTE_DRAFTS.memoOnly,
        text: '비밀번호는 공유기 뒷면에 있어요.',
      },
      {
        name: '저장을 보낸 채 꺼진 녹음',
        note: RELEASED_VOICE_NOTE_DRAFTS.pending,
        text: '이미 적었을 수 있어요',
      },
      {
        name: '할 일과 메모를 저장한 녹음',
        note: RELEASED_VOICE_NOTE_DRAFTS.applied,
        text: 'Call the dentist on Monday.',
      },
    ])('1.19.0까지가 남긴 $name을 연다', async ({ note, text }) => {
      // When
      await renderVoiceNote(voiceNoteSchema.parse(note));

      // Then
      expect(await screen.findByText(text)).toBeOnTheScreen();
    });

    it('글자로 옮긴 말이 없는 녹음은 정리하기 없이 소리만 듣게 한다', async () => {
      // When
      await renderVoiceNote({ sentences: [] });

      // Then
      expect(await screen.findByTestId('voice-note-sound-only')).toBeOnTheScreen();
      expect(screen.queryByTestId('voice-note-digest')).toBeNull();
    });

    it('이 휴대폰에 없는 녹음이면 알리고 녹음 목록을 연다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { di } = await renderVoiceNote({});
      await act(async () => di.voiceNoteStorageService.discard(ACCOUNT_ID, DRAFT_ID));

      // When
      await user.press(await screen.findByRole('button', { name: '녹음 보기' }));

      // Then
      expect(screen.getByTestId('voice-note-not-found')).toBeOnTheScreen();
      expect(router.replace).toHaveBeenCalledWith('/voice-notes');
    });

    it('이미 할 일을 추가한 녹음은 할 일 탭에서 다시 추가하지 않게 안내한다', async () => {
      // Given
      const appliedAt = toInstant('2026-11-02T00:00:00.000Z');

      // When
      await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: null, appliedAt },
        { tab: 'todos' },
      );

      // Then
      expect(await screen.findByTestId('voice-note-applied')).toHaveTextContent(
        /할 일을 추가했어요/,
      );
    });

    it('할 일을 추가한 녹음은 할 일 탭이 추가한 수를 세고 몇 개를 추가했는지 알린다', async () => {
      // Given
      stubWindowDimensions(390);
      const appliedAt = toInstant('2026-11-02T00:00:00.000Z');

      // When
      await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: null, appliedAt, appliedTodoCount: 2 },
        { tab: 'todos' },
      );

      // Then
      expect(await screen.findByTestId('voice-note-applied')).toHaveTextContent(
        /할 일 2개를 추가했어요/,
      );
      expect(screen.getByText('할 일 2')).toBeOnTheScreen();
    });

    it('할 일 저장을 누르고 화면을 떠나도 응답이 오면 저장했다고 초안에 남긴다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient, di, unmount } = await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: planDraftWithTodo },
        { tab: 'todos' },
      );
      const saved = createPendingResponse(ok({ todos: [], memo: null }));
      httpClient.post.mockReturnValue(saved.response);
      expect(await screen.findByRole('button', { name: /^할 일 \d+개 추가$/ })).toBeEnabled();
      await user.press(screen.getByRole('button', { name: /^할 일 \d+개 추가$/ }));
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));

      // When
      await act(async () => unmount());
      await act(async () => saved.settle());

      // Then
      await waitFor(() =>
        expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.appliedAt).toEqual(
          expect.any(String),
        ),
      );
    });

    it('할 일 저장 응답을 놓치고 다시 열어 눌러도 같은 키로 보낸다', async () => {
      // Given
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const { httpClient, di, unmount } = await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: planDraftWithTodo },
        { tab: 'todos' },
      );
      httpClient.post.mockRejectedValue(new NetworkError());
      expect(await screen.findByRole('button', { name: /^할 일 \d+개 추가$/ })).toBeEnabled();
      await user.press(screen.getByRole('button', { name: /^할 일 \d+개 추가$/ }));
      await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
      const firstKey = httpClient.post.mock.calls[0]?.[2]?.headers?.['Idempotency-Key'];
      expect(await screen.findByRole('button', { name: /^할 일 \d+개 추가$/ })).toBeEnabled();

      // When
      await act(async () => unmount());
      const reopened = di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID);

      // Then
      expect(reopened?.planApplyRequest?.idempotencyKey).toBe(firstKey);
    });
  });

  describe('정리 요청', () => {
    setupFakeTimersPerTest({ advanceTimers: true });

    it('들은 문장을 구간과 함께 보내고 받은 요약·핵심·할 일 카드를 초안에 담아 이벤트를 한 번 보낸다', async () => {
      // Given
      const { httpClient, di, analytics } = await renderVoiceNote({});
      httpClient.post.mockResolvedValue(
        ok(
          createVoiceNoteDigestDto({
            plan: {
              actions: [
                {
                  type: 'CREATE_TODO',
                  key: 'a1',
                  title: '시안 만들기',
                  startDate: '2026-11-05',
                  endDate: null,
                  scheduledTime: null,
                  repeat: null,
                  visibility: null,
                  items: [],
                  categoryId: null,
                  duplicateOfTodoId: null,
                },
              ],
              omittedTodoCount: 0,
            },
          }),
        ),
      );

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '정리하기' }));

      // Then
      expect(await screen.findByText('요약이에요')).toBeOnTheScreen();
      const [digest] = findPosts(httpClient, 'v1/voice-notes/digest');
      expect(digest?.[1]).toEqual({
        text: '이번 주 목표는 온보딩 이탈을 줄이는 거예요.',
        durationSeconds: 178,
        spokenAt: '2026-11-01T00:00:00.000Z',
        notifyWhenDone: { noteId: DRAFT_ID },
        segments: [
          {
            startMs: 12_000,
            text: '이번 주 목표는 온보딩 이탈을 줄이는 거예요.',
            isBookmarked: false,
          },
        ],
      });
      const saved = di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID);
      expect(saved?.digest?.title).toBe('온보딩 회의');
      expect(saved?.digest?.keyPoints).toHaveLength(1);
      expect(saved?.planDraft?.form.actions.map((action) => action.title)).toEqual(['시안 만들기']);
      expect(saved?.digestRequest).toBeNull();
      expect(getTrackedEvents(analytics, 'voice_plan_generated')).toHaveLength(1);
      expect(analytics.trackEvent).toHaveBeenCalledWith(
        'voice_plan_generated',
        expect.objectContaining({ source: 'voice_note', todo_count: 1, charged: true }),
      );
    });
  });

  describe('할 일 고르기와 저장', () => {
    setupFakeTimersPerTest({ advanceTimers: true });

    async function renderTodosTab() {
      const rendered = await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: planDraftWithThreeTodos },
        { tab: 'todos' },
      );
      await screen.findByTestId('plan-review-apply');

      return rendered;
    }

    function getApplyKeys(httpClient: ReturnType<typeof createHttpClientStub>) {
      return findPosts(httpClient, 'v1/action-plans/apply').map(
        ([, , config]) => config?.headers?.['Idempotency-Key'],
      );
    }

    it('고른 카드를 묶어 보인 순서로 저장하고 추가한 수를 초안에 남겨 이벤트를 한 번 보낸다', async () => {
      // Given
      const { httpClient, di, analytics } = await renderTodosTab();
      httpClient.post.mockResolvedValue(
        ok({
          todos: [
            createTodoDto({ id: 1, title: '운동' }),
            createTodoDto({ id: 2, title: '장보기' }),
            createTodoDto({ id: 3, title: '회의' }),
          ],
          memo: null,
        }),
      );

      // When
      await fireEvent.press(screen.getByTestId('plan-review-apply'));

      // Then
      expect(await screen.findByTestId('voice-note-applied')).toHaveTextContent(
        /할 일 3개를 추가했어요/,
      );
      const applied = findPosts(httpClient, 'v1/action-plans/apply');
      expect(applied).toHaveLength(1);
      expect(applied[0]?.[1]).toEqual({
        source: 'VOICE_NOTE',
        actions: [
          expect.objectContaining({ key: 'todo-1', title: '운동', categoryId: 1 }),
          expect.objectContaining({ key: 'todo-3', title: '장보기', categoryId: 1 }),
          expect.objectContaining({ key: 'todo-2', title: '회의', categoryId: 2 }),
        ],
      });
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.appliedAt).toEqual(
        expect.any(String),
      );
      expect(getTrackedEvents(analytics, 'voice_plan_applied')).toHaveLength(1);
      expect(analytics.trackEvent).toHaveBeenCalledWith('voice_plan_applied', {
        source: 'voice_note',
        todo_count: 3,
        memo_count: 0,
        skipped_count: 0,
      });
    });

    it('추가한 바로 뒤에 되돌리면 만든 할 일을 지우고 고르던 카드로 돌아간다', async () => {
      // Given
      const { httpClient, di } = await renderTodosTab();
      httpClient.post.mockResolvedValue(
        ok({ todos: [createTodoDto({ id: 1, title: '운동' })], memo: null }),
      );
      httpClient.delete.mockResolvedValue(ok({ message: '할 일이 삭제되었습니다.' }));
      await fireEvent.press(screen.getByLabelText('회의 추가하기'));
      await fireEvent.press(screen.getByTestId('plan-review-apply'));

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '되돌리기' }));

      // Then
      expect(await screen.findByTestId('plan-review-apply')).toBeOnTheScreen();
      expect(screen.getByLabelText('회의 추가하기')).not.toBeChecked();
      expect(httpClient.delete).toHaveBeenCalledTimes(1);
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)).toMatchObject({
        appliedAt: null,
        appliedTodoCount: null,
        planApplyRequest: null,
      });
    });

    it('되돌리지 못하면 추가한 채로 두고 알린다', async () => {
      // Given
      const { httpClient } = await renderTodosTab();
      httpClient.post.mockResolvedValue(
        ok({ todos: [createTodoDto({ id: 1, title: '운동' })], memo: null }),
      );
      httpClient.delete.mockRejectedValue(new NetworkError());
      await fireEvent.press(screen.getByTestId('plan-review-apply'));

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '되돌리기' }));

      // Then
      expect(await screen.findByText('되돌리지 못했어요')).toBeOnTheScreen();
      expect(screen.getByTestId('voice-note-applied')).toBeOnTheScreen();
    });

    it('체크를 끄고 제목을 고친 카드는 뺀 채 고친 제목으로 보내고 고른 상태는 초안에 남는다', async () => {
      // Given
      const { httpClient, di } = await renderTodosTab();
      httpClient.post.mockRejectedValue(new NetworkError());
      await fireEvent.press(screen.getByLabelText('회의 추가하기'));
      await fireEvent.press(screen.getByText('운동'));
      await fireEvent.changeText(await screen.findByLabelText('할 일 제목'), '아침 운동');
      await fireEvent.press(screen.getByTestId('plan-todo-edit-confirm'));
      expect(await screen.findByText('아침 운동')).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('button', { name: '할 일 2개 추가' }));

      // Then
      await waitFor(() => expect(findPosts(httpClient, 'v1/action-plans/apply')).toHaveLength(1));
      expect(findPosts(httpClient, 'v1/action-plans/apply')[0]?.[1]).toEqual({
        source: 'VOICE_NOTE',
        actions: [
          expect.objectContaining({ key: 'todo-1', title: '아침 운동' }),
          expect.objectContaining({ key: 'todo-3', title: '장보기' }),
        ],
      });
      await act(() => jest.advanceTimersByTimeAsync(2_000));
      const kept = di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID);
      expect(
        kept?.planDraft?.form.actions.map(({ title, isSelected }) => ({ title, isSelected })),
      ).toEqual([
        { title: '아침 운동', isSelected: true },
        { title: '회의', isSelected: false },
        { title: '장보기', isSelected: true },
      ]);
    });

    it('저장에 실패한 뒤 같은 카드로 다시 누르면 같은 키로 보내고 고쳐서 누르면 새 키로 보낸다', async () => {
      // Given
      const { httpClient } = await renderTodosTab();
      httpClient.post.mockRejectedValue(new NetworkError());
      await fireEvent.press(screen.getByTestId('plan-review-apply'));
      await waitFor(() => expect(getApplyKeys(httpClient)).toHaveLength(1));
      await waitFor(() => expect(screen.getByTestId('plan-review-apply')).toBeEnabled());
      // 저장 버튼의 연타 가드(600ms)가 지난 뒤에 다시 누른다
      await act(() => jest.advanceTimersByTimeAsync(600));

      // When
      await fireEvent.press(screen.getByTestId('plan-review-apply'));
      await waitFor(() => expect(getApplyKeys(httpClient)).toHaveLength(2));
      await waitFor(() => expect(screen.getByTestId('plan-review-apply')).toBeEnabled());
      await fireEvent.press(screen.getByLabelText('회의 추가하기'));
      await act(() => jest.advanceTimersByTimeAsync(600));
      await fireEvent.press(screen.getByTestId('plan-review-apply'));
      await waitFor(() => expect(getApplyKeys(httpClient)).toHaveLength(3));

      // Then
      const keys = getApplyKeys(httpClient);
      expect(keys[1]).toBe(keys[0]);
      expect(keys[2]).not.toBe(keys[0]);
    });

    it('할 일 추가를 같은 프레임에 두 번 눌러도 저장 요청과 저장 이벤트는 한 번이다', async () => {
      // Given
      const { httpClient, analytics } = await renderTodosTab();
      const saved = createPendingResponse(ok({ todos: [], memo: null }));
      httpClient.post.mockReturnValue(saved.response);
      const apply = screen.getByTestId('plan-review-apply');

      // When
      await act(async () => {
        await fireEvent.press(apply);
        await fireEvent.press(apply);
      });

      // Then
      expect(getApplyKeys(httpClient)).toHaveLength(1);

      // When
      await act(async () => saved.settle());
      await act(() => jest.advanceTimersByTimeAsync(1_000));

      // Then
      expect(getTrackedEvents(analytics, 'voice_plan_applied')).toHaveLength(1);
      expect(getApplyKeys(httpClient)).toHaveLength(1);
    });
  });

  describe('조회와 다시 그리기', () => {
    setupFakeTimersPerTest();

    // 결과 화면 맨 위만 재생을 멈추려고 화면 떠남을 구독해, 그 호출 수가 맨 위가 그려진 횟수다
    function countScreenRenders() {
      return jest.mocked(useIsFocused).mock.calls.length;
    }

    it('캐시에 있는 값으로 열면 서버에 다시 묻지 않는다', async () => {
      // When
      const { httpClient } = await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: planDraftWithThreeTodos },
        { tab: 'todos' },
      );
      await screen.findByTestId('plan-review-apply');

      // Then
      expect(httpClient.get).not.toHaveBeenCalled();
    });

    it('카드의 체크를 바꿔도 결과 화면 맨 위는 다시 그려지지 않는다', async () => {
      // Given
      await renderVoiceNote(
        { digest: createVoiceNoteDigest(), planDraft: planDraftWithThreeTodos },
        { tab: 'todos' },
      );
      const checkbox = await screen.findByLabelText('회의 추가하기');
      const renderCountBeforeToggle = countScreenRenders();

      // When
      await fireEvent.press(checkbox);
      await fireEvent.press(checkbox);
      await fireEvent.press(checkbox);

      // Then
      expect(screen.getByRole('button', { name: '할 일 2개 추가' })).toBeOnTheScreen();
      expect(countScreenRenders()).toBe(renderCountBeforeToggle);
    });
  });
});
