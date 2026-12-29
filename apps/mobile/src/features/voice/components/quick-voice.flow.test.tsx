import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import {
  AI_DATA_SHARING_CONSENT,
  AI_DATA_SHARING_DECISION,
  PLAN_CATALOG,
} from '@aido/api/vocabulary';
import { fail, ok } from '@src/core/errors/result';
import type { SpeechEvent } from '@src/core/ports/speech-recognizer';
import {
  createEntitlementSnapshotDto,
  ENTITLEMENT_NOW,
} from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { createAllSeenCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import { createConsentDto } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { createTodoCategorySummaryDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createTodoDto } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { createTodoServer } from '@src/features/planning/todo/__tests__/todo.test-utils';
import { NetworkError, TimeoutError } from '@src/shared/errors';
import {
  createAnalyticsStub,
  createApiError,
  createAppLifecycleGatewayStub,
  createPendingResponse,
  createSpeechRecognizerStub,
  createTestDi,
  createTestQueryClient,
  createVoiceNoteStorageFake,
  deliverQueryNotifications,
  getTrackedEvents,
  type SpeechRecognizerStub,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useIsFocused } from 'expo-router';
import { Suspense } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import { createSpokenVoiceNote, createVoiceNoteDigest } from '../__tests__/voice-note.fixtures';
import {
  createAppliedPlanDto,
  createPlannedTodo,
  createSpeechCapabilities,
  createSpokenDraft,
  createTodoPlan,
} from '../__tests__/voice.fixtures';
import { PLAN_IN_PROGRESS_RETRY } from '../constants/voice.constants';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import { type QuickVoiceDraft, quickVoiceDraftSchema } from '../domains/quick-voice-draft.model';
import type { VoiceNote } from '../domains/voice-note.model';
import { QuickVoice } from './quick-voice';
import { VoiceNoteDigestNotice } from './voice-note-digest-notice';

const ACCOUNT_ID = createCurrentUserDto().userId;
/** 휴대폰도 할 일 하나로 읽는 말. 내일은 11월 6일이다 */
const ONE_TODO = '내일 오후 3시 치과';
/** 휴대폰이 하나로 읽는 말. 내 카테고리 "업무"의 이름이 들어 있다 */
const WORK_TODO = '내일 업무 메일 보내기';
const SEVERAL_TODOS = '빨래하고 청소하기';

function createPlanAction(overrides: Record<string, unknown>) {
  return {
    type: 'CREATE_TODO',
    key: 'a1',
    title: '빨래',
    startDate: '2026-11-05',
    endDate: null,
    scheduledTime: null,
    repeat: null,
    visibility: null,
    priority: 'NONE',
    reminderMinutes: null,
    items: [],
    categoryId: null,
    duplicateOfTodoId: null,
    ...overrides,
  };
}

const DENTIST = createPlanAction({
  title: '치과',
  startDate: '2026-11-06',
  scheduledTime: '15:00',
  categoryId: 2,
});
const LAUNDRY = createPlanAction({ key: 'a1', title: '빨래' });
const CLEANING = createPlanAction({ key: 'a2', title: '청소', categoryId: 2 });
const GROCERIES = createPlanAction({ key: 'a3', title: '장보기' });

const AGREED_CONSENT = createConsentDto({
  aiDataSharingDecision: AI_DATA_SHARING_DECISION.AGREED,
  aiDataSharingConsentVersion: AI_DATA_SHARING_CONSENT.VERSION,
});

function createQuickPlanDto(actions: unknown[], charged = true) {
  return {
    plan: { actions, omittedTodoCount: 0 },
    meta: {
      model: 'm',
      processingTimeMs: 1,
      tokenUsage: { input: 1, output: 1 },
      promptVersion: 'quick-plan@1',
    },
    featureQuota: null,
    charged,
  };
}

function TodoListScreen({ shouldShowHint = false }: { shouldShowHint?: boolean }) {
  const isFeedScrolling = useSharedValue(false);

  return (
    <QuickVoice
      isFeedScrolling={isFeedScrolling}
      isRowHeld={false}
      shouldShowHint={shouldShowHint}
      restingNotice={
        <Suspense fallback={null}>
          <VoiceNoteDigestNotice />
        </Suspense>
      }
    />
  );
}

const USED_UP = { used: { AI_PARSE: PLAN_CATALOG.AI_PARSE.free } };

interface RenderQuickVoiceOptions {
  entitlements?: Parameters<typeof createEntitlementSnapshotDto>[0];
  /** AI에 글을 보내도 된다고 답했는지. 기본은 동의했다 */
  hasAiConsent?: boolean;
  /** 앱이 꺼지기 전에 남긴 말 */
  draft?: QuickVoiceDraft;
  /** 이 휴대폰에 있는 녹음 */
  voiceNote?: VoiceNote;
}

async function renderQuickVoice({
  entitlements,
  hasAiConsent = true,
  draft,
  voiceNote,
}: RenderQuickVoiceOptions = {}) {
  let entitlementsDto = createEntitlementSnapshotDto(entitlements);
  const httpClient = createTodoServer({
    get: {
      'v1/entitlements': async () => ok(entitlementsDto),
      'v1/auth/consent': ok(hasAiConsent ? AGREED_CONSENT : createConsentDto()),
    },
  });
  const queryClient = createTestQueryClient();
  const speechRecognizer = createSpeechRecognizerStub();
  const appLifecycle = createAppLifecycleGatewayStub();
  const analytics = createAnalyticsStub();
  const di = createTestDi({
    ports: {
      httpClient,
      queryClient,
      ...createVoiceNoteStorageFake().ports,
      syncStorage: createAllSeenCoachmarkStorage(ACCOUNT_ID).syncStorage,
      speechRecognizer,
      appLifecycle,
      analytics,
    },
  });
  if (draft != null) {
    di.quickVoiceDraftService.save(ACCOUNT_ID, draft);
  }
  if (voiceNote != null) {
    di.voiceNoteDraftRepository.save(ACCOUNT_ID, voiceNote);
  }

  const { rerender } = await renderScreen(<TodoListScreen />, {
    di,
    withLocalDate: true,
    withOverlay: true,
  });
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await act(() => deliverQueryNotifications());

  return {
    httpClient,
    speechRecognizer,
    appLifecycle,
    signOutEpoch: di.signOutEpoch,
    analytics,
    findDraft: () => di.quickVoiceDraftService.find(ACCOUNT_ID),
    subscribePremium: async () => {
      entitlementsDto = createEntitlementSnapshotDto({ tier: 'PREMIUM' });
      await act(() => invalidateEntitlements(queryClient));
    },
    // 화면은 떠 있는 채 맨 앞만 바뀐다. 다 본 안내라 아무 일도 하지 않는 값을 함께 바꿔 다시 그리게 한다
    leaveScreen: async () => {
      jest.mocked(useIsFocused).mockReturnValue(false);
      await rerender(<TodoListScreen shouldShowHint />);
    },
    returnToScreen: async () => {
      jest.mocked(useIsFocused).mockReturnValue(true);
      await rerender(<TodoListScreen />);
    },
  };
}

/** 고양이를 누르고 말한다. 마이크는 아직 열려 있다 */
async function startSpeaking(
  speechRecognizer: SpeechRecognizerStub,
  transcript: string,
  { isFinal = true }: { isFinal?: boolean } = {},
) {
  const startCount = speechRecognizer.start.mock.calls.length;
  await fireEvent.press(screen.getByTestId('quick-voice-button'));
  await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(startCount + 1));
  await act(async () => speechRecognizer.emit({ type: 'start' }));
  await act(async () =>
    speechRecognizer.emit({ type: 'result', transcript, isFinal, segments: [] }),
  );
}

async function speak(speechRecognizer: SpeechRecognizerStub, transcript: string) {
  await startSpeaking(speechRecognizer, transcript);
  await fireEvent.press(screen.getByTestId('quick-voice-button'));
  await act(async () => speechRecognizer.emit({ type: 'end' }));
}

async function waitForLanguageRecovery() {
  const scene = await renderQuickVoice();
  const { speechRecognizer } = scene;
  await startSpeaking(speechRecognizer, ONE_TODO);
  await fireEvent.press(screen.getByText('English'));
  await waitFor(() => expect(speechRecognizer.stop).toHaveBeenCalledTimes(1));
  await act(async () => speechRecognizer.emit({ type: 'end' }));
  expect(speechRecognizer.start).toHaveBeenLastCalledWith(
    expect.objectContaining({ locale: 'en-US' }),
  );
  const recovery = Promise.withResolvers<ReturnType<typeof createSpeechCapabilities>>();
  speechRecognizer.getCapabilities.mockReturnValueOnce(recovery.promise);
  await act(async () => {
    speechRecognizer.emit({ type: 'error', code: 'language-not-supported' });
    speechRecognizer.emit({ type: 'end' });
  });
  expect(speechRecognizer.getCapabilities).toHaveBeenLastCalledWith('quick', 'ko-KR');
  expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
  return { ...scene, recovery };
}

async function pressButton(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** 고른 카드를 폼이 확인한 뒤에 누른다 */
async function pressAdd() {
  const button = await screen.findByTestId('plan-review-apply');
  await waitFor(() => expect(button).toBeEnabled());
  await fireEvent.press(button);
}

type TodoServer = ReturnType<typeof createTodoServer>;

function findPosts(httpClient: TodoServer, path: string) {
  return httpClient.post.mock.calls
    .filter(([postPath]) => postPath === path)
    .map(([, body, config]) => ({ body, key: config?.headers?.['Idempotency-Key'] }));
}

function findSplitRequests(httpClient: TodoServer) {
  return findPosts(httpClient, 'v1/quick-plans');
}

function findAddRequests(httpClient: TodoServer) {
  return findPosts(httpClient, 'v1/action-plans/apply');
}

describe('QuickVoice', () => {
  setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

  describe('할 일 하나', () => {
    it('AI가 정리한 날짜와 카테고리로 묻지 않고 적고, 어디에 적었는지 알린다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([DENTIST])));
      httpClient.post.mockResolvedValueOnce(
        ok({
          todos: [
            createTodoDto({
              title: '치과',
              category: createTodoCategorySummaryDto({ id: 2, name: '업무' }),
            }),
          ],
          memo: null,
        }),
      );

      // When
      await speak(speechRecognizer, ONE_TODO);

      // Then
      expect(await screen.findByText(/치과 · 업무$/)).toBeOnTheScreen();
      expect(findSplitRequests(httpClient).map(({ body }) => body)).toEqual([
        { text: ONE_TODO, source: 'VOICE', spokenAt: expect.any(String) },
      ]);
      expect(findAddRequests(httpClient).map(({ body }) => body)).toEqual([
        {
          source: 'QUICK_VOICE',
          actions: [
            expect.objectContaining({
              title: '치과',
              startDate: '2026-11-06',
              scheduledTime: '15:00',
              categoryId: 2,
            }),
          ],
        },
      ]);
    });

    it('AI가 카테고리를 고르지 못하면 말에 든 내 카테고리 이름을 따른다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(
        ok(createQuickPlanDto([createPlanAction({ title: '업무 메일 보내기' })])),
      );
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['업무 메일 보내기'])));

      // When
      await speak(speechRecognizer, WORK_TODO);

      // Then
      await screen.findByRole('button', { name: '되돌리기' });
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [expect.objectContaining({ categoryId: 2 })],
      });
    });

    it('AI를 쓴 것은 되돌려도 다시 열어 고칠 수 있고, AI를 다시 부르지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([DENTIST])));
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));
      httpClient.delete.mockResolvedValueOnce(ok({ message: '지웠어요' }));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('되돌리기');
      await pressButton('다시 열기');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(httpClient.delete.mock.calls).toEqual([['v1/todos/1']]);
      expect(findSplitRequests(httpClient)).toHaveLength(1);
    });

    it('답을 받지 못하면 다시 눌러도 같은 키로 보내 두 번 적히지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([DENTIST])));
      httpClient.post.mockRejectedValueOnce(new TimeoutError());
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('다시 시도');

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(2));
      const [first, second] = findAddRequests(httpClient);
      expect(second).toEqual(first);
    });

    it('답을 받지 못한 뒤 직접 입력을 고르면 먼저 같은 키로 확인하고, 저장됐으면 입력 창을 열지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([DENTIST])));
      httpClient.post.mockRejectedValueOnce(new TimeoutError());
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('직접 입력');

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      const [first, second] = findAddRequests(httpClient);
      expect(second).toEqual(first);
      expect(router.push).not.toHaveBeenCalled();
    });

    it('적는 사이 카테고리가 지워졌으면 첫 카테고리로 한 번 다시 적는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(
        ok(createQuickPlanDto([{ ...DENTIST, categoryId: 99 }])),
      );
      httpClient.post.mockResolvedValueOnce(fail(createApiError(ErrorCode.AI_1315)));
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));

      // When
      await speak(speechRecognizer, ONE_TODO);

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      expect(findAddRequests(httpClient).map(({ body }) => body)).toEqual([
        { source: 'QUICK_VOICE', actions: [expect.objectContaining({ categoryId: 99 })] },
        { source: 'QUICK_VOICE', actions: [expect.objectContaining({ categoryId: 1 })] },
      ]);
    });
  });

  describe('할 일 여러 개', () => {
    it('묻지 않고 AI에 보내 고르는 자리를 연다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));

      // When
      await speak(speechRecognizer, SEVERAL_TODOS);

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(findSplitRequests(httpClient).map(({ body }) => body)).toEqual([
        { text: SEVERAL_TODOS, source: 'VOICE', spokenAt: expect.any(String) },
      ]);
      expect(findAddRequests(httpClient)).toHaveLength(0);
    });

    it('서버가 아직 처리 중이면 같은 키와 내용으로 다시 물어 고르는 자리를 연다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(fail(createApiError(ErrorCode.AI_1314)));
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));

      // When
      await speak(speechRecognizer, SEVERAL_TODOS);
      await act(() => jest.advanceTimersByTimeAsync(PLAN_IN_PROGRESS_RETRY.delayMs));

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      const requests = findSplitRequests(httpClient);
      expect(requests).toHaveLength(2);
      const [first, second] = requests;
      expect(first?.key).toEqual(expect.any(String));
      expect(second).toEqual(first);
    });
  });

  describe('바꾼 언어를 지원하지 않을 때', () => {
    it('그 자리에 있으면 앞에서 들은 말을 남기고 이전 언어로 한 번만 이어 듣는다', async () => {
      // Given
      const { recovery, speechRecognizer, analytics, findDraft } = await waitForLanguageRecovery();

      // When
      await act(async () => recovery.resolve(createSpeechCapabilities()));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(3);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ locale: 'ko-KR' }),
      );
      expect(getTrackedEvents(analytics, 'voice_capture_started')).toHaveLength(1);
      expect(findDraft()?.text).toBe(ONE_TODO);
    });

    it.each<{
      scenario: string;
      leave: (scene: Awaited<ReturnType<typeof waitForLanguageRecovery>>) => Promise<void>;
    }>([
      {
        scenario: '화면을 닫으면',
        leave: async () => {
          await screen.unmount();
        },
      },
      {
        scenario: '다른 탭에 다녀오면',
        leave: async ({ leaveScreen, returnToScreen }) => {
          await leaveScreen();
          await returnToScreen();
        },
      },
      {
        scenario: '앱을 뒤로 보냈다가 돌아오면',
        leave: async ({ appLifecycle }) => {
          await act(async () => appLifecycle.emit('background'));
          await act(async () => appLifecycle.emit('active'));
        },
      },
      {
        scenario: '로그아웃하면',
        leave: ({ signOutEpoch }) => act(async () => signOutEpoch.advance()),
      },
    ])('이전 언어를 확인하는 사이 $scenario 늦은 답이 마이크를 열지 않는다', async ({ leave }) => {
      // Given
      const scene = await waitForLanguageRecovery();

      // When
      await leave(scene);
      await act(async () => scene.recovery.resolve(createSpeechCapabilities()));
      await act(async () => scene.speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(scene.speechRecognizer.start).toHaveBeenCalledTimes(2);
    });

    it('이전 언어의 기능 확인도 실패하면 지원하지 않는 언어로 다시 열지 않는다', async () => {
      // Given
      const { recovery, speechRecognizer, httpClient } = await waitForLanguageRecovery();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([DENTIST])));
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));

      // When
      await act(async () => recovery.reject(new Error('native')));

      // Then
      await waitFor(() => expect(findSplitRequests(httpClient)).toHaveLength(1));
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(findSplitRequests(httpClient).map(({ body }) => body)).toEqual([
        { text: ONE_TODO, source: 'VOICE', spokenAt: expect.any(String) },
      ]);
    });
  });

  describe('인식기가 끝나는 방식', () => {
    it.each<{ scenario: string; events: SpeechEvent[] }>([
      {
        scenario: '마지막 결과를 주고 끝나도(iOS)',
        events: [
          { type: 'result', transcript: SEVERAL_TODOS, isFinal: true, segments: [] },
          { type: 'end' },
        ],
      },
      {
        scenario: '조각 결과만 준 채 client 오류로 끝나도(Android)',
        events: [{ type: 'error', code: 'client' }, { type: 'end' }],
      },
      {
        scenario: '끝났다는 신호가 두 번 와도',
        events: [{ type: 'end' }, { type: 'end' }],
      },
    ])('$scenario 들은 말을 한 번만 보낸다', async ({ events }) => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      await startSpeaking(speechRecognizer, SEVERAL_TODOS, { isFinal: false });
      await fireEvent.press(screen.getByTestId('quick-voice-button'));

      // When
      await act(async () => {
        for (const event of events) {
          speechRecognizer.emit(event);
        }
      });

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(findSplitRequests(httpClient).map(({ body }) => body)).toEqual([
        { text: SEVERAL_TODOS, source: 'VOICE', spokenAt: expect.any(String) },
      ]);
    });

    it('아무 말도 듣지 못했으면 AI를 부르지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      await fireEvent.press(screen.getByTestId('quick-voice-button'));
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // When
      await fireEvent.press(screen.getByTestId('quick-voice-button'));
      await act(async () => {
        speechRecognizer.emit({ type: 'error', code: 'no-speech' });
        speechRecognizer.emit({ type: 'end' });
      });

      // Then
      expect(httpClient.post).not.toHaveBeenCalled();
    });
  });

  describe('AI 횟수', () => {
    it('무료면 듣는 동안 AI를 쓴다는 것과 남은 횟수를 먼저 보인다', async () => {
      // Given
      const { speechRecognizer } = await renderQuickVoice({
        entitlements: { used: { AI_PARSE: PLAN_CATALOG.AI_PARSE.free - 1 } },
      });

      // When
      await startSpeaking(speechRecognizer, ONE_TODO);

      // Then
      expect(screen.getByText('AI 1번 사용 · 지금 1번 남음')).toBeOnTheScreen();
    });

    it('프리미엄이면 횟수를 보이지 않는다', async () => {
      // Given
      const { speechRecognizer } = await renderQuickVoice({ entitlements: { tier: 'PREMIUM' } });

      // When
      await startSpeaking(speechRecognizer, ONE_TODO);

      // Then
      expect(screen.queryByText(/AI 1번 사용/)).toBeNull();
    });
  });

  describe('AI 동의', () => {
    it('동의하기 전에는 보내지 않고, 동의하면 말한 글을 그대로 보낸다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice({ hasAiConsent: false });
      httpClient.patch.mockResolvedValueOnce(ok(AGREED_CONSENT));
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      await speak(speechRecognizer, SEVERAL_TODOS);
      await screen.findByTestId('ai-consent-sheet');
      expect(httpClient.post).not.toHaveBeenCalled();

      // When
      await pressButton('동의하고 계속');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(findSplitRequests(httpClient).map(({ body }) => body)).toEqual([
        { text: SEVERAL_TODOS, source: 'VOICE', spokenAt: expect.any(String) },
      ]);
    });

    it('나중에를 누르면 휴대폰이 읽어 적고, 다음 말부터는 다시 묻지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice({ hasAiConsent: false });
      httpClient.post.mockResolvedValue(ok(createAppliedPlanDto(['치과'])));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('나중에');
      await screen.findByRole('button', { name: '되돌리기' });
      await speak(speechRecognizer, WORK_TODO);

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(2));
      expect(findSplitRequests(httpClient)).toHaveLength(0);
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [
          expect.objectContaining({
            title: '치과',
            startDate: '2026-11-06',
            scheduledTime: '15:00',
          }),
        ],
      });
    });
  });

  describe('AI를 쓸 수 없는데 하나로 읽히는 말', () => {
    it('횟수를 다 썼으면 보내지 않고, 이름을 말한 카테고리에 휴대폰이 적는다', async () => {
      // Given
      const { httpClient, speechRecognizer, analytics } = await renderQuickVoice({
        entitlements: USED_UP,
      });
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['업무 메일 보내기'])));

      // When
      await speak(speechRecognizer, WORK_TODO);

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      expect(findSplitRequests(httpClient)).toHaveLength(0);
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [expect.objectContaining({ startDate: '2026-11-06', categoryId: 2 })],
      });
      expect(getTrackedEvents(analytics, 'limit_reached_shown')).toHaveLength(0);
    });

    it.each([
      { scenario: '제때 답하지 않으면', error: new TimeoutError() },
      { scenario: '인터넷이 잠깐 끊기면', error: new NetworkError() },
    ])('AI가 $scenario 묻지 않고 휴대폰이 읽어 적는다', async ({ error }) => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockRejectedValueOnce(error);
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));

      // When
      await speak(speechRecognizer, ONE_TODO);

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      expect(findAddRequests(httpClient).map(({ body }) => body)).toEqual([
        {
          source: 'QUICK_VOICE',
          actions: [
            expect.objectContaining({
              title: '치과',
              startDate: '2026-11-06',
              scheduledTime: '15:00',
              categoryId: 1,
            }),
          ],
        },
      ]);
    });

    it('인터넷이 계속 끊겨 있으면 저장도 못 했다고 알리고, 다시 시도하면 같은 키로 보낸다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice();
      httpClient.post.mockRejectedValueOnce(new NetworkError());
      httpClient.post.mockRejectedValueOnce(new NetworkError());
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('다시 시도');

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      const [first, second] = findAddRequests(httpClient);
      expect(second).toEqual(first);
    });

    it('휴대폰이 적은 것은 되돌리면 남긴 말도 지운다', async () => {
      // Given
      const { httpClient, speechRecognizer, findDraft } = await renderQuickVoice({
        entitlements: USED_UP,
      });
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['치과'])));
      httpClient.delete.mockResolvedValueOnce(ok({ message: '지웠어요' }));
      await speak(speechRecognizer, ONE_TODO);

      // When
      await pressButton('되돌리기');

      // Then
      await waitFor(() => expect(findDraft()).toBeNull());
      expect(httpClient.delete.mock.calls).toEqual([['v1/todos/1']]);
    });
  });

  describe('나눈 결과 고르기', () => {
    /** 나눈 결과가 뜬 자리까지 간다 */
    async function renderReview(actions: unknown[]) {
      const rendered = await renderQuickVoice({ entitlements: { tier: 'PREMIUM' } });
      rendered.httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto(actions)));
      await speak(rendered.speechRecognizer, SEVERAL_TODOS);
      await screen.findByTestId('quick-voice-review');
      return rendered;
    }

    it('체크를 끈 카드는 빼고 고친 제목으로 보낸다', async () => {
      // Given
      const { httpClient } = await renderReview([LAUNDRY, CLEANING]);
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['화장실 청소'])));
      await fireEvent.press(screen.getByLabelText('빨래 추가하기'));
      await fireEvent.press(screen.getByText('청소'));
      await fireEvent.changeText(await screen.findByLabelText('할 일 제목'), '화장실 청소');
      await fireEvent.press(screen.getByTestId('plan-todo-edit-confirm'));

      // When
      await pressButton('할 일 1개 추가');

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(1));
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [expect.objectContaining({ key: 'a2', title: '화장실 청소' })],
      });
    });

    it('카테고리가 나뉘어 온 카드는 묶어 보인 순서로 보낸다', async () => {
      // Given
      const { httpClient } = await renderReview([LAUNDRY, CLEANING, GROCERIES]);
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['빨래', '장보기', '청소'])));

      // When
      await pressAdd();

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(1));
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [
          expect.objectContaining({ key: 'a1', categoryId: 1 }),
          expect.objectContaining({ key: 'a3', categoryId: 1 }),
          expect.objectContaining({ key: 'a2', categoryId: 2 }),
        ],
      });
    });

    it('추가를 같은 프레임에 두 번 눌러도 저장 요청과 저장 이벤트는 한 번이다', async () => {
      // Given
      const { httpClient, analytics } = await renderReview([LAUNDRY, CLEANING]);
      const saved = createPendingResponse(ok(createAppliedPlanDto(['빨래', '청소'])));
      httpClient.post.mockReturnValue(saved.response);
      const apply = screen.getByTestId('plan-review-apply');
      await waitFor(() => expect(apply).toBeEnabled());

      // When
      await act(async () => {
        await fireEvent.press(apply);
        await fireEvent.press(apply);
      });
      await act(async () => saved.settle());

      // Then
      expect(await screen.findByRole('button', { name: '되돌리기' })).toBeOnTheScreen();
      expect(findAddRequests(httpClient)).toHaveLength(1);
      expect(getTrackedEvents(analytics, 'voice_plan_applied')).toEqual([
        { source: 'quick_voice', todo_count: 2, skipped_count: 0 },
      ]);
    });

    it('다시 말하기를 누르면 저장하지 않고 새로 듣는다', async () => {
      // Given
      const { httpClient, speechRecognizer, analytics } = await renderReview([LAUNDRY, CLEANING]);

      // When
      await fireEvent.press(screen.getByTestId('quick-voice-restart'));

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(2));
      expect(findAddRequests(httpClient)).toHaveLength(0);
      expect(getTrackedEvents(analytics, 'voice_capture_started')).toHaveLength(2);
    });

    it('차감한 결과를 되돌려도 AI를 다시 부르지 않고 열어 새 키로 적는다', async () => {
      // Given
      const { httpClient } = await renderReview([LAUNDRY, CLEANING]);
      httpClient.post.mockResolvedValue(ok(createAppliedPlanDto(['빨래', '청소'])));
      httpClient.delete.mockResolvedValue(ok({ message: '지웠어요' }));
      await pressAdd();
      await pressButton('되돌리기');

      // When
      await pressButton('다시 열기');
      await pressAdd();

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(2));
      expect(findSplitRequests(httpClient)).toHaveLength(1);
      const [first, second] = findAddRequests(httpClient);
      expect(second?.body).toEqual(first?.body);
      expect(second?.key).not.toBe(first?.key);
    });
  });

  describe('AI를 쓸 수 없는데 하나로 읽히지 않는 말', () => {
    /** 정리를 부탁하고 준 답을 받은 자리까지 간다 */
    async function renderFailedSplit(
      respond: (post: TodoServer['post']) => void,
      transcript = SEVERAL_TODOS,
    ) {
      const rendered = await renderQuickVoice();
      respond(rendered.httpClient.post);
      await speak(rendered.speechRecognizer, transcript);
      return rendered;
    }

    it('인터넷이 끊기면 들은 말을 보이고, 다시 정리할 때 같은 키로 보내 두 번 차감되지 않는다', async () => {
      // Given
      const { httpClient } = await renderFailedSplit((post) => {
        post.mockRejectedValueOnce(new NetworkError());
        post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      });
      expect(await screen.findByText('인터넷이 끊겼어요')).toBeOnTheScreen();
      expect(screen.getByTestId('quick-voice-note')).toHaveTextContent(/빨래하고 청소하기/);

      // When
      await pressButton('다시 정리하기');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      const [first, second] = findSplitRequests(httpClient);
      expect(second).toEqual(first);
    });

    it('다른 내용으로 쓴 키가 거절되면 같은 말을 새 키로 다시 정리한다', async () => {
      // Given
      const { httpClient } = await renderFailedSplit((post) => {
        post.mockResolvedValueOnce(fail(createApiError(ErrorCode.AI_1318)));
        post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      });

      // When
      await pressButton('다시 정리하기');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      const requests = findSplitRequests(httpClient);
      expect(requests).toHaveLength(2);
      const [first, second] = requests;
      expect(second?.body).toEqual(first?.body);
      expect(first?.key).toEqual(expect.any(String));
      expect(second?.key).toEqual(expect.any(String));
      expect(second?.key).not.toBe(first?.key);
    });

    it('횟수를 세지 않는 프리미엄에게는 차감하지 않았다고 말하지 않는다', async () => {
      // Given
      const { httpClient, speechRecognizer } = await renderQuickVoice({
        entitlements: { tier: 'PREMIUM' },
      });
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([], false)));

      // When
      await speak(speechRecognizer, ONE_TODO);

      // Then
      expect(await screen.findByText('할 일을 찾지 못했어요')).toBeOnTheScreen();
      expect(screen.queryByText('횟수는 차감되지 않았어요.')).toBeNull();
    });

    it('할 일을 하나도 찾지 못하면 하나로 읽히는 말도 말없이 적지 않고, 차감하지 않았다고 알린다', async () => {
      // When
      const { httpClient } = await renderFailedSplit((post) => {
        post.mockResolvedValueOnce(ok(createQuickPlanDto([], false)));
        post.mockResolvedValueOnce(ok(createAppliedPlanDto([ONE_TODO])));
      }, ONE_TODO);

      // Then
      expect(await screen.findByText('횟수는 차감되지 않았어요.')).toBeOnTheScreen();
      expect(findAddRequests(httpClient)).toHaveLength(0);

      // When
      await pressButton('그대로 추가');

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(1));
    });

    it('동의가 필요하다고 거절돼 나중에를 누르면 들은 말을 든 채 AI 없는 길로 돌아온다', async () => {
      // Given
      const { httpClient } = await renderFailedSplit((post) => {
        post.mockResolvedValueOnce(fail(createApiError(ErrorCode.AI_1311)));
        post.mockResolvedValueOnce(ok(createAppliedPlanDto([SEVERAL_TODOS])));
      });

      // When
      await pressButton('나중에');

      // Then
      expect(await screen.findByRole('button', { name: '그대로 하나로' })).toBeOnTheScreen();
      expect(screen.getByTestId('quick-voice-note')).toHaveTextContent(/빨래하고 청소하기/);

      // When
      await pressButton('그대로 하나로');

      // Then
      await waitFor(() => expect(findAddRequests(httpClient)).toHaveLength(1));
      expect(findAddRequests(httpClient)[0]?.body).toEqual({
        source: 'QUICK_VOICE',
        actions: [expect.objectContaining({ title: SEVERAL_TODOS })],
      });
    });

    it('다른 기기가 마지막 횟수를 써 거절돼도 들은 말과 AI 없는 길이 남는다', async () => {
      // When
      const { analytics } = await renderFailedSplit((post) =>
        post.mockResolvedValueOnce(fail(createApiError(ErrorCode.AI_1303))),
      );

      // Then
      await waitFor(() =>
        expect(getTrackedEvents(analytics, 'limit_reached_shown')).toEqual([
          expect.objectContaining({ surface: 'feed_voice', trigger: 'server' }),
        ]),
      );
      expect(screen.getByTestId('quick-voice-note')).toHaveTextContent(/빨래하고 청소하기/);
      expect(screen.getByRole('button', { name: '그대로 하나로' })).toBeOnTheScreen();
    });

    it('횟수를 다 쓴 자리에서 구독이 늦게 확인돼도 다시 말하지 않고 이어서 정리한다', async () => {
      // Given
      const { httpClient, speechRecognizer, subscribePremium } = await renderQuickVoice({
        entitlements: USED_UP,
      });
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      await speak(speechRecognizer, SEVERAL_TODOS);
      await screen.findByRole('button', { name: '그대로 하나로' });
      expect(findSplitRequests(httpClient)).toHaveLength(0);

      // When
      await subscribePremium();

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(findSplitRequests(httpClient)).toHaveLength(1);
    });
  });

  describe('말을 남기기', () => {
    it('듣는 동안 다른 화면으로 가면 마이크를 놓고, 돌아오면 들은 말을 다시 열 수 있다', async () => {
      // Given
      const { speechRecognizer, leaveScreen, returnToScreen, findDraft } = await renderQuickVoice();
      await startSpeaking(speechRecognizer, ONE_TODO);

      // When
      await leaveScreen();

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalled();
      expect(findDraft()?.text).toBe(ONE_TODO);

      // When
      await returnToScreen();

      // Then
      expect(await screen.findByRole('button', { name: '다시 열기' })).toBeOnTheScreen();
    });

    it('정리하다 앱이 꺼지면 다시 열 때 같은 키로 물어 두 번 차감되지 않는다', async () => {
      // Given
      const closed = await renderQuickVoice();
      closed.httpClient.post.mockReturnValue(
        createPendingResponse(ok(createQuickPlanDto([]))).response,
      );
      await speak(closed.speechRecognizer, SEVERAL_TODOS);
      await waitFor(() => expect(findSplitRequests(closed.httpClient)).toHaveLength(1));
      const draft = quickVoiceDraftSchema.parse(closed.findDraft());
      await screen.unmount();
      const { httpClient } = await renderQuickVoice({ draft });
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));

      // When
      await pressButton('다시 열기');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(findSplitRequests(httpClient)).toEqual(findSplitRequests(closed.httpClient));
    });

    it('앱이 꺼지기 전에 나눠 둔 결과는 AI를 다시 부르지 않고 연다', async () => {
      // Given
      const { httpClient } = await renderQuickVoice({
        draft: createSpokenDraft({
          text: SEVERAL_TODOS,
          stage: 'review',
          isCharged: true,
          plan: createPlanReviewDraft(
            createTodoPlan(
              createPlannedTodo({ actionId: 'a1', title: '빨래' }),
              createPlannedTodo({ actionId: 'a2', title: '청소' }),
            ),
          ),
        }),
      });

      // When
      await pressButton('다시 열기');

      // Then
      expect(await screen.findByTestId('quick-voice-review')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: '할 일 2개 추가' })).toBeOnTheScreen();
      expect(findSplitRequests(httpClient)).toHaveLength(0);
    });

    it('직접 입력을 고르면 들은 말을 채운 입력 창을 열고, 적지 않고 닫으면 그 말을 다시 권한다', async () => {
      // Given
      const { speechRecognizer, leaveScreen, returnToScreen } = await renderQuickVoice();
      await startSpeaking(speechRecognizer, ONE_TODO);

      // When
      await pressButton('직접 입력');

      // Then
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo/new',
        params: { date: '2026-11-05', title: ONE_TODO },
      });

      // When
      await leaveScreen();
      await returnToScreen();

      // Then
      expect(await screen.findByRole('button', { name: '다시 열기' })).toBeOnTheScreen();
    });

    it('입력 창을 그냥 닫은 뒤 새로 말해 나눈 결과는 적은 뒤 되돌려도 남는다', async () => {
      // Given
      const { httpClient, speechRecognizer, leaveScreen, returnToScreen, findDraft } =
        await renderQuickVoice({ entitlements: { tier: 'PREMIUM' } });
      httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
      httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['빨래', '청소'])));
      httpClient.delete.mockResolvedValue(ok({ message: '지웠어요' }));
      await startSpeaking(speechRecognizer, ONE_TODO);
      await pressButton('직접 입력');
      await leaveScreen();
      await returnToScreen();
      await speak(speechRecognizer, SEVERAL_TODOS);
      await pressAdd();

      // When
      await pressButton('되돌리기');

      // Then
      expect(await screen.findByRole('button', { name: '다시 열기' })).toBeOnTheScreen();
      expect(findDraft()?.plan?.form.actions).toHaveLength(2);
    });
  });

  it('다른 화면에 있는 동안 녹음 정리가 끝났으면 알리고, 열어 본 뒤에는 다시 말하지 않는다', async () => {
    // Given
    const voiceNote = createSpokenVoiceNote({
      digest: createVoiceNoteDigest(),
      isDigestAnnounced: false,
    });
    const { leaveScreen, returnToScreen } = await renderQuickVoice({ voiceNote });
    expect(await screen.findByText('녹음 정리가 끝났어요')).toBeOnTheScreen();

    // When
    await pressButton('열기');
    await leaveScreen();
    await returnToScreen();

    // Then
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/voice-notes/[draftId]',
      params: { draftId: voiceNote.draftId },
    });
    expect(screen.getByTestId('quick-voice-button')).toBeOnTheScreen();
    expect(screen.queryByText('녹음 정리가 끝났어요')).toBeNull();
  });

  it('말하고 정리하고 저장하는 동안 동작마다 이벤트를 한 번씩 보낸다', async () => {
    // Given
    const { httpClient, speechRecognizer, analytics } = await renderQuickVoice();
    httpClient.post.mockResolvedValueOnce(ok(createQuickPlanDto([LAUNDRY, CLEANING])));
    httpClient.post.mockResolvedValueOnce(ok(createAppliedPlanDto(['빨래', '청소'])));

    // When
    await speak(speechRecognizer, SEVERAL_TODOS);
    await pressAdd();
    await screen.findByRole('button', { name: '되돌리기' });

    // Then
    const events = [
      'voice_capture_start_tapped',
      'voice_capture_started',
      'voice_capture_finished',
      'voice_plan_generated',
      'voice_plan_applied',
      'voice_plan_failed',
    ] as const;
    expect(events.map((name) => [name, getTrackedEvents(analytics, name).length])).toEqual([
      ['voice_capture_start_tapped', 1],
      ['voice_capture_started', 1],
      ['voice_capture_finished', 1],
      ['voice_plan_generated', 1],
      ['voice_plan_applied', 1],
      ['voice_plan_failed', 0],
    ]);
  });
});
