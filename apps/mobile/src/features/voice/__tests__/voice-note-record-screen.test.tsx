import type { SpeechPermission } from '@src/core/ports/speech-recognizer';
import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import '@src/shared/i18n/init';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createAllSeenCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import {
  createAnalyticsStub,
  createAppLifecycleGatewayStub,
  createHttpClientStub,
  createAppLoggerStub,
  createLocalFileSystemFake,
  createMemoryKeyValueStorage,
  createSpeechRecognizerStub,
  createVoiceNoteStorageFake,
  createTestQueryClient,
  createTestDi,
  getTrackedEvents,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useIsFocused } from 'expo-router';

import VoiceNoteRecordScreen from '../../../../app/(app)/voice-notes/record';

const ACCOUNT_ID = 'user-1';
const RECORDING_DIRECTORY = ['voice-notes', ACCOUNT_ID];
const DENIED = { status: 'denied', canAskAgain: true, missing: 'microphone' } as const;
let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

interface OpenRecordScreenOptions {
  snapshot?: ReturnType<typeof createEntitlementSnapshot>;
  /** 기기에 남은 저장 공간 */
  availableBytes?: number | null;
  isMicrophoneDenied?: boolean;
}

async function openRecordScreen({
  snapshot = createEntitlementSnapshot(),
  availableBytes = null,
  isMicrophoneDenied = false,
}: OpenRecordScreenOptions = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockReturnValue(new Promise(() => undefined));
  const speechRecognizer = createSpeechRecognizerStub();
  const appLifecycle = createAppLifecycleGatewayStub();
  if (isMicrophoneDenied) {
    speechRecognizer.getPermission.mockResolvedValue(DENIED);
    speechRecognizer.requestPermission.mockResolvedValue(DENIED);
  }
  const files = createLocalFileSystemFake();
  files.setAvailableBytes(availableBytes);
  const voice = createVoiceNoteStorageFake(files);
  const analytics = createAnalyticsStub();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  queryClient.setQueryData(ENTITLEMENT_QUERY_KEYS.snapshot(), snapshot);
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), { categories: [] });

  const di = createTestDi({
    ports: {
      queryClient,
      httpClient,
      syncStorage: createAllSeenCoachmarkStorage(ACCOUNT_ID).syncStorage,
      storage: createMemoryKeyValueStorage(),
      speechRecognizer,
      appLifecycle,
      analytics,
      ...voice.ports,
      logger,
    },
  });
  await renderScreen(<VoiceNoteRecordScreen />, { di, withLocalDate: true, withOverlay: true });

  return {
    speechRecognizer,
    appLifecycle,
    di,
    files,
    analytics,
    draftStorage: voice.ports.draftStorage,
  };
}

async function renderRecordScreen(snapshot = createEntitlementSnapshot()) {
  const rendered = await openRecordScreen({ snapshot });
  await waitFor(() => expect(rendered.speechRecognizer.start).toHaveBeenCalled());
  await act(async () => rendered.speechRecognizer.emit({ type: 'start' }));

  return rendered;
}

const say = (speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>, transcript: string) =>
  act(async () =>
    speechRecognizer.emit({ type: 'result', transcript, isFinal: true, segments: [] }),
  );

describe('VoiceNoteRecordScreen', () => {
  describe('녹음 화면', () => {
    // 화면을 내린 뒤 남는 토스트·초안 쓰기·늦은 녹음 대기 타이머가 진짜 타이머로 남아 worker를 붙잡지 않게 한다
    setupFakeTimersPerTest({ advanceTimers: true });

    it('화면이 열리면 듣기를 시작하고 무료 사용자의 남은 시간을 서버 값으로 보여 준다', async () => {
      // Given
      const snapshot = createEntitlementSnapshot({ tier: 'FREE' });

      // When
      await renderRecordScreen(snapshot);

      // Then
      expect(screen.getByText('3:00 남음')).toBeTruthy();
      expect(screen.getByTestId('voice-note-pause')).toBeTruthy();
    });

    it('권한을 허락하지 않으면 듣지 않고 온 곳으로 돌아간다', async () => {
      // When
      const { speechRecognizer, di } = await openRecordScreen({ isMicrophoneDenied: true });

      // Then
      await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
    });

    it('끝까지 녹음할 자리가 없으면 듣기를 시작하지 않고 녹음 목록으로 이끈다', async () => {
      // Given
      const { speechRecognizer } = await openRecordScreen({ availableBytes: 0 });

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '녹음 보기' }));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(router.replace).toHaveBeenCalledWith('/voice-notes');
    });

    it('알림을 눌러 다른 화면이 올라오면 듣기를 멈추고 들은 내용을 남긴다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');

      // When
      jest.mocked(useIsFocused).mockReturnValueOnce(false);
      await say(speechRecognizer, '둘째 문장.');

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalled();
      expect(screen.getByTestId('voice-note-resume')).toBeTruthy();
      expect(screen.getByText('첫 문장.')).toBeTruthy();
    });

    it('일시정지하면 들은 내용이 남아 있다고 알리고 이어서 녹음과 끝내기를 보인다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');

      // When
      await fireEvent.press(screen.getByTestId('voice-note-pause'));

      // Then
      expect(screen.getByText('잠시 멈췄어요')).toBeTruthy();
      expect(screen.getByTestId('voice-note-resume')).toBeTruthy();
      expect(screen.getByTestId('voice-note-summarize')).toBeTruthy();
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    });

    it('들은 내용 없이 일시정지하면 남아 있다고 말하지 않고 닫기와 이어서 녹음을 보인다', async () => {
      // Given
      await renderRecordScreen();

      // When
      await fireEvent.press(screen.getByTestId('voice-note-pause'));

      // Then
      expect(screen.getByText('아직 들은 내용은 없어요')).toBeTruthy();
      expect(screen.queryByText(/모두 남아 있어요/)).toBeNull();
      expect(screen.queryByTestId('voice-note-summarize')).toBeNull();
      expect(screen.getByTestId('voice-note-resume')).toBeTruthy();
    });

    it('들은 내용 없이 멈춘 화면에서 닫으면 초안 없이 나간다', async () => {
      // Given
      const { di } = await renderRecordScreen();
      await fireEvent.press(screen.getByTestId('voice-note-pause'));

      // When
      await fireEvent.press(screen.getByTestId('voice-note-stopped-close'));

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
    });

    it('글자를 못 받고 인식이 실패하면 남아 있다고 말하지 않고 닫을 수 있다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'audio-capture' }));

      // Then
      expect(screen.getAllByText('녹음이 멈췄어요')).toHaveLength(1);
      expect(screen.getByText(/아직 들은 내용은 없어요/)).toBeTruthy();
      expect(screen.queryByText(/모두 남아 있어요/)).toBeNull();
      expect(screen.getByTestId('voice-note-stopped-close')).toBeTruthy();
    });

    it('듣다가 권한이 꺼져 멈추면 이유와 설정 열기를 보이고 들은 내용으로는 정리할 수 있다', async () => {
      // Given
      const { speechRecognizer, di } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'not-allowed' }));
      await fireEvent.press(screen.getByTestId('voice-note-permission-settings'));

      // Then
      expect(screen.getByText('마이크나 음성 인식이 꺼져 있어요')).toBeTruthy();
      expect(screen.getByText('첫 문장.')).toBeTruthy();
      expect(screen.getByTestId('voice-note-summarize')).toBeTruthy();
      expect(screen.queryByTestId('voice-note-resume')).toBeNull();
      expect(di.externalLink.openSettings).toHaveBeenCalledTimes(1);
    });

    it('들은 내용 없이 끝내면 남기지 않고 알리고 그만두기로 나간다', async () => {
      // Given
      const { speechRecognizer, di } = await renderRecordScreen();
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await screen.findByText('녹음된 말이 없어요');

      // When
      await fireEvent.press(screen.getByTestId('voice-note-empty-leave'));

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(router.replace).not.toHaveBeenCalled();
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
    });

    it('들은 내용 없이 끝낸 뒤 다시 녹음을 누르면 새 녹음을 처음부터 듣는다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // When
      await fireEvent.press(await screen.findByTestId('voice-note-empty-retry'));

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(2));
      expect(screen.queryByText('녹음된 말이 없어요')).toBeNull();
      expect(screen.getByTestId('voice-note-pause')).toBeTruthy();
    });

    it('글자는 못 받았어도 소리가 남았으면 버리지 않고 그 녹음을 연다', async () => {
      // Given
      const { speechRecognizer, di, files } = await renderRecordScreen();
      const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
      await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));

      // When
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      const [saved] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
      expect(saved?.sentences).toEqual([]);
      expect(saved?.recordings).toHaveLength(1);
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/voice-notes/[draftId]',
        params: { draftId: saved?.draftId },
      });
    });

    describe('한도를 다 쓴 녹음', () => {
      it('들은 내용 없이 한도를 다 쓰면 정리해준다고 말하지 않고 정리 버튼도 두지 않는다', async () => {
        // Given
        await renderRecordScreen(createEntitlementSnapshot({ tier: 'FREE' }));

        // When
        await act(async () => jest.advanceTimersByTime(181_000));

        // Then
        expect(await screen.findByText('무료는 한 번에 3분까지 녹음해요')).toBeTruthy();
        expect(screen.queryByText(/정리해드릴게요/)).toBeNull();
        expect(screen.queryByTestId('voice-note-summarize')).toBeNull();
        expect(screen.getByTestId('voice-note-stopped-close')).toBeTruthy();
      });

      it('무료 한도를 다 쓰면 들은 데까지 정리하거나 구독 화면을 열 수 있다', async () => {
        // Given
        const { speechRecognizer, analytics } = await renderRecordScreen(
          createEntitlementSnapshot({ tier: 'FREE' }),
        );
        await say(speechRecognizer, '첫 문장.');
        await act(async () => jest.advanceTimersByTime(181_000));

        // When
        await fireEvent.press(await screen.findByTestId('voice-note-premium'));

        // Then
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/paywall',
          params: { feature: 'VOICE_NOTE' },
        });
        expect(getTrackedEvents(analytics, 'limit_reached_shown')).toHaveLength(1);
        expect(getTrackedEvents(analytics, 'limit_reached_cta_tapped')).toHaveLength(1);
        const gate = { feature: 'voice_note', surface: 'voice_note', presentation: 'inline' };
        expect(getTrackedEvents(analytics, 'premium_gate_shown')).toEqual([gate]);
        expect(getTrackedEvents(analytics, 'premium_gate_cta_tapped')).toEqual([gate]);
        expect(screen.getByTestId('voice-note-summarize')).toBeTruthy();
      });

      it('프리미엄이 한도를 다 쓰면 스스로 끝내지 않고 지금 정리할지 나중에 할지 고르게 한다', async () => {
        // Given
        // 30분을 1초씩 흘리면 화면을 1,800번 그리므로 서버가 주는 한도를 줄여 본다
        const { speechRecognizer, analytics } = await renderRecordScreen(
          createEntitlementSnapshot({ tier: 'PREMIUM', maxSeconds: { VOICE_NOTE: 300 } }),
        );
        await say(speechRecognizer, '첫 문장.');

        // When
        await act(async () => jest.advanceTimersByTime(301_000));

        // Then
        expect(await screen.findByText('한 번에 5분까지 녹음할 수 있어요')).toBeTruthy();
        expect(screen.getByTestId('voice-note-later')).toBeTruthy();
        expect(screen.getByTestId('voice-note-summarize')).toBeTruthy();
        expect(router.replace).not.toHaveBeenCalled();
        expect(getTrackedEvents(analytics, 'limit_reached_shown')).toEqual([]);
      });
    });

    it('끝내면 초안을 저장하고 정리 화면으로 바꾼다', async () => {
      // Given
      const { speechRecognizer, di } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');

      // When
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () =>
        speechRecognizer.emit({ type: 'recording-saved', uri: 'file:///recording_a.wav' }),
      );
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toHaveLength(1);
      expect(router.back).not.toHaveBeenCalled();
    });

    it('자막 없이 녹음만 남을 때 공간이 부족해도 유일한 음성을 지우지 않고 다시 저장한다', async () => {
      // Given
      const { speechRecognizer, di, files, draftStorage } = await renderRecordScreen();
      const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
      const writeDraft = draftStorage.set.getMockImplementation();
      await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
      draftStorage.set.mockImplementation(() => {
        throw new Error('disk full');
      });
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      const retry = await screen.findByRole('button', { name: '다시 저장' });
      expect(files.listFiles(RECORDING_DIRECTORY)).toHaveLength(1);
      expect(router.replace).not.toHaveBeenCalled();

      // When
      draftStorage.set.mockImplementation((key, value) => writeDraft?.(key, value));
      await fireEvent.press(retry);

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      const [saved] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
      expect(saved?.recordings).toHaveLength(1);
      expect(saved?.sentences).toEqual([]);
    });

    it('저장 공간이 없어 끝내지 못하면 알리고, 자리를 만든 뒤 다시 저장하면 그 녹음을 연다', async () => {
      // Given
      const { speechRecognizer, di, draftStorage } = await renderRecordScreen();
      const writeDraft = draftStorage.set.getMockImplementation();
      await say(speechRecognizer, '꼭 남아야 하는 말');
      draftStorage.set.mockImplementation(() => {
        throw new Error('disk full');
      });
      await fireEvent.press(screen.getByTestId('voice-note-finish'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      const saveAgainButton = await screen.findByRole('button', { name: '다시 저장' });
      expect(router.replace).not.toHaveBeenCalled();

      // When
      draftStorage.set.mockImplementation((key, value) => writeDraft?.(key, value));
      await fireEvent.press(saveAgainButton);

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      const [saved] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
      expect(saved?.sentences.map(({ text }) => text)).toEqual(['꼭 남아야 하는 말']);
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/voice-notes/[draftId]',
        params: { draftId: saved?.draftId },
      });
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('글자가 없을 때 닫으면 초안 없이 바로 나간다', async () => {
      // Given
      const { di } = await renderRecordScreen();

      // When
      await fireEvent.press(screen.getByLabelText('닫기'));

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
    });

    it('자막이 늦어져도 녹음이 시작된 뒤에는 지우기 전에 묻는다', async () => {
      // Given
      const { speechRecognizer, files } = await renderRecordScreen();
      const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
      await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));

      // When
      await fireEvent.press(screen.getByLabelText('닫기'));

      // Then
      expect(await screen.findByText('녹음을 끝낼까요?')).toBeTruthy();
      expect(router.back).not.toHaveBeenCalled();
    });

    it('글자가 있을 때 닫으면 바로 나가지 않고 묻는다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');

      // When
      await act(async () => {
        fireEvent.press(screen.getByLabelText('닫기')).catch(jest.fn());
      });

      // Then
      expect(await screen.findByText('녹음을 끝낼까요?')).toBeTruthy();
      expect(router.back).not.toHaveBeenCalled();
    });

    it('이어서 녹음을 누른 직후 닫아도 글자가 있으면 지우지 않고 묻는다', async () => {
      // Given
      const { speechRecognizer, di } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');
      await fireEvent.press(screen.getByTestId('voice-note-pause'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await fireEvent.press(screen.getByTestId('voice-note-resume'));

      // When
      await act(async () => {
        fireEvent.press(screen.getByLabelText('닫기')).catch(jest.fn());
      });

      // Then
      expect(await screen.findByText('녹음을 끝낼까요?')).toBeTruthy();
      expect(router.back).not.toHaveBeenCalled();
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toHaveLength(1);
    });

    it('듣기 시작 전에 끝내기를 확인해도 글자를 들고 정리 화면으로 넘어간다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      await say(speechRecognizer, '첫 문장.');
      await fireEvent.press(screen.getByTestId('voice-note-pause'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await fireEvent.press(screen.getByTestId('voice-note-resume'));
      await act(async () => {
        fireEvent.press(screen.getByLabelText('닫기')).catch(jest.fn());
      });

      // When
      await screen.findByText('녹음을 끝낼까요?');
      await fireEvent.press(screen.getAllByText('끝내기').at(-1) ?? screen.getByText('계속 녹음'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      expect(router.back).not.toHaveBeenCalled();
    });

    describe('시작 신호가 없는 이어 듣기', () => {
      it('인식기가 시작 신호를 주지 않으면 잠시 뒤 멈추지 않고 실패로 알린다', async () => {
        // Given
        const { speechRecognizer } = await renderRecordScreen();
        await say(speechRecognizer, '첫 문장.');
        await fireEvent.press(screen.getByTestId('voice-note-pause'));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
        await fireEvent.press(screen.getByTestId('voice-note-resume'));

        // When
        await act(async () => jest.advanceTimersByTime(11_000));

        // Then
        expect(screen.getByTestId('voice-note-summarize')).toBeTruthy();
      });
    });

    it('앱에 돌아와 직접 이어 들은 뒤 앞 언어의 권한 답이 와도 새 녹음을 멈추지 않는다', async () => {
      // Given
      const { speechRecognizer, appLifecycle } = await renderRecordScreen();
      const permission = Promise.withResolvers<SpeechPermission>();
      speechRecognizer.getPermission.mockReturnValueOnce(permission.promise);
      await fireEvent.press(screen.getByText('English'));
      expect(speechRecognizer.getPermission).toHaveBeenLastCalledWith('note', 'en-US');
      await act(async () => appLifecycle.emit('background'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await act(async () => appLifecycle.emit('active'));
      await fireEvent.press(screen.getByTestId('voice-note-resume'));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // When
      await act(async () => permission.resolve({ status: 'granted', canAskAgain: true }));

      // Then
      expect(speechRecognizer.stop).not.toHaveBeenCalled();
      expect(speechRecognizer.getCapabilities).not.toHaveBeenCalledWith('note', 'en-US');
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ locale: 'ko-KR' }),
      );
    });

    it('언어를 바꿀 때 그 언어에 필요한 권한을 거절하면 듣던 언어로 이어 간다', async () => {
      // Given
      const { speechRecognizer } = await renderRecordScreen();
      speechRecognizer.getPermission.mockResolvedValue(DENIED);
      speechRecognizer.requestPermission.mockResolvedValue(DENIED);

      // When
      await fireEvent.press(screen.getByText('English'));

      // Then
      await waitFor(() =>
        expect(speechRecognizer.requestPermission).toHaveBeenCalledWith('note', 'en-US'),
      );
      expect(speechRecognizer.stop).not.toHaveBeenCalled();
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
    });

    describe('기기에 남는 초안', () => {
      it('일시정지하면 그때까지 들은 문장을 바로 저장하고 녹음 파일이 오면 조각으로 더한다', async () => {
        // Given
        const { speechRecognizer, di, files } = await renderRecordScreen();
        const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
        await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
        await say(speechRecognizer, '첫 문장.');

        // When
        await fireEvent.press(screen.getByTestId('voice-note-pause'));

        // Then
        const [paused] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
        expect(paused?.sentences).toHaveLength(1);
        expect(paused?.recordings).toHaveLength(0);

        // When
        await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
        await fireEvent.press(screen.getByTestId('voice-note-summarize'));

        // Then
        await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
        const [saved] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
        expect(saved?.sentences).toHaveLength(1);
        expect(saved?.recordings).toHaveLength(1);
      });

      it('이어 들은 뒤 끝내면 두 구간의 문장과 녹음 조각을 한 초안에 남기고 그 초안으로 넘긴다', async () => {
        // Given
        const { speechRecognizer, di, files } = await renderRecordScreen();
        const firstUri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
        const secondUri = files.addFile(RECORDING_DIRECTORY, 'recording_b.wav');
        await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: firstUri }));
        await say(speechRecognizer, '첫 문장.');
        await fireEvent.press(screen.getByTestId('voice-note-pause'));
        await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: firstUri }));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
        await fireEvent.press(screen.getByTestId('voice-note-resume'));
        await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(2));
        await act(async () => speechRecognizer.emit({ type: 'start' }));
        await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: secondUri }));
        await say(speechRecognizer, '둘째 문장.');

        // When
        await fireEvent.press(screen.getByTestId('voice-note-finish'));
        await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: secondUri }));
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // Then
        await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
        const drafts = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
        expect(drafts).toHaveLength(1);
        expect(drafts[0]?.sentences.map(({ text }) => text)).toEqual(['첫 문장.', '둘째 문장.']);
        expect(drafts[0]?.recordings).toHaveLength(2);
        expect(router.replace).toHaveBeenCalledWith({
          pathname: '/voice-notes/[draftId]',
          params: { draftId: drafts[0]?.draftId },
        });
      });

      it('시작·이어 듣기·끝내기마다 분석 이벤트를 한 번씩 보낸다', async () => {
        // Given
        const { speechRecognizer, analytics } = await renderRecordScreen();
        await say(speechRecognizer, '첫 문장.');
        await fireEvent.press(screen.getByTestId('voice-note-pause'));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
        await fireEvent.press(screen.getByTestId('voice-note-resume'));
        await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(2));
        await act(async () => speechRecognizer.emit({ type: 'start' }));

        // When
        await fireEvent.press(screen.getByTestId('voice-note-finish'));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
        await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));

        // Then
        expect(getTrackedEvents(analytics, 'voice_capture_started')).toHaveLength(1);
        expect(getTrackedEvents(analytics, 'voice_capture_resumed')).toHaveLength(1);
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(1);
        expect(analytics.trackEvent).toHaveBeenCalledWith(
          'voice_capture_finished',
          expect.objectContaining({ mode: 'note', outcome: 'completed', pause_count: 1 }),
        );
      });
    });
  });
});
