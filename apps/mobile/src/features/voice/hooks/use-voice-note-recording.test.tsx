import '@src/shared/i18n/init';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { OverlayProvider, Text } from '@src/shared/ui';
import {
  createAnalyticsStub,
  createLocalFileSystemFake,
  createAppLoggerStub,
  createMemorySyncStorage,
  createSpeechRecognizerStub,
  createTestDi,
  createVoiceNoteStorageFake,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Activity } from 'react';
import { Pressable } from 'react-native';

import { createSpokenVoiceNote, createVoiceNoteSentence } from '../__tests__/voice-note.fixtures';
import { offlineModelDeclinedStoredValue } from '../schemas/offline-model-declined-storage.schema';
import {
  useVoiceNoteRecording,
  useLiveVoiceNoteCaptions,
  type VoiceNoteCaptionSource,
} from './use-voice-note-recording';

const ACCOUNT_ID = 'user-1';
const RECORDING_DIRECTORY = ['voice-notes', ACCOUNT_ID];
let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

interface ProbeProps {
  seedDraftId?: string;
  maxSeconds: number | null;
  onLimitReached: () => void;
  onFinished: (draftId: string) => void;
  onEmpty: () => void;
  onNoSpace: () => void;
}

function CaptionProbe({ source }: { source: VoiceNoteCaptionSource }) {
  const { sentences, interimText } = useLiveVoiceNoteCaptions(source);
  return (
    <>
      <Text testID="captions">{sentences.map(({ text }) => text).join('|')}</Text>
      <Text testID="interim">{interimText}</Text>
    </>
  );
}

function RecordingProbe({ onRender, ...props }: ProbeProps & { onRender?: () => void }) {
  onRender?.();
  const [recording, recorder] = useVoiceNoteRecording({
    accountId: ACCOUNT_ID,
    locale: 'ko-KR',
    entry: 'quick_voice_upgrade',
    ...props,
  });

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="start"
        onPress={() => {
          recorder.start({ startLocale: 'ko-KR', hintWords: [] }).catch(jest.fn());
        }}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="pause" onPress={recorder.pause} />
      <Pressable accessibilityRole="button" accessibilityLabel="resume" onPress={recorder.resume} />
      <Pressable accessibilityRole="button" accessibilityLabel="finish" onPress={recorder.finish} />
      <Pressable testID="mark" onPress={recorder.mark} />
      <Pressable testID="save-again" onPress={recorder.saveAgain} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="discard"
        onPress={recorder.discard}
      />
      <Text testID="status">{recording.state.status}</Text>
      <Text testID="unsaved">{String(recording.isUnsaved)}</Text>
      <Text testID="draft-id">{recording.draftId}</Text>
      <CaptionProbe source={recording.captions} />
    </>
  );
}

/** 거절한 언어는 계정 범위 저장소(암호화 초안 저장소)에 남는다 */
function createOfflineModelDeclines(draftStorage = createMemorySyncStorage()) {
  const toScope = (locale: SpeechLocale) => ({ accountId: ACCOUNT_ID, locale });
  return {
    draftStorage,
    hasDeclined: (locale: SpeechLocale) =>
      readStoredValue(draftStorage, offlineModelDeclinedStoredValue, toScope(locale)) != null,
    saveDeclined: (locale: SpeechLocale) =>
      writeStoredValue(draftStorage, offlineModelDeclinedStoredValue, 'declined', toScope(locale)),
  };
}

async function renderRecording({
  maxSeconds = null,
  canDownloadOnDeviceModel = false,
  files = createLocalFileSystemFake(),
  offlineModelDeclines = createOfflineModelDeclines(),
}: {
  maxSeconds?: number | null;
  canDownloadOnDeviceModel?: boolean;
  files?: ReturnType<typeof createLocalFileSystemFake>;
  offlineModelDeclines?: ReturnType<typeof createOfflineModelDeclines>;
} = {}) {
  const speechRecognizer = createSpeechRecognizerStub();
  speechRecognizer.getCapabilities.mockResolvedValue({
    isAvailable: true,
    canRecognizeOnDevice: !canDownloadOnDeviceModel,
    canDownloadOnDeviceModel,
    canSaveRecording: true,
    canContinue: true,
  });
  const analytics = createAnalyticsStub();
  const di = createTestDi({
    ports: {
      speechRecognizer,
      localFileSystem: files,
      draftStorage: offlineModelDeclines.draftStorage,
      analytics,
      logger,
    },
  });
  const handlers = {
    onRender: jest.fn(),
    onLimitReached: jest.fn(),
    onFinished: jest.fn(),
    onEmpty: jest.fn(),
    onNoSpace: jest.fn(),
  };

  await renderScreen(<RecordingProbe maxSeconds={maxSeconds} {...handlers} />, {
    di,
    withOverlay: true,
  });

  return { speechRecognizer, di, analytics, ...handlers };
}

const start = async (speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>) => {
  await userEvent.press(screen.getByRole('button', { name: 'start' }));
  await act(async () => speechRecognizer.emit({ type: 'start' }));
};

const say = (
  speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
  transcript: string,
  isFinal = true,
) => act(async () => speechRecognizer.emit({ type: 'result', transcript, isFinal, segments: [] }));

describe('useVoiceNoteRecording', () => {
  setupFakeTimersPerTest({ advanceTimers: true });

  it('이미 말하는 동안에는 중간 글자가 길어져도 자막만 바뀌고 녹음 조작부를 다시 그리지 않는다', async () => {
    // Given
    const { speechRecognizer, onRender } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '내일', false);
    onRender.mockClear();

    // When
    await say(speechRecognizer, '내일 장', false);
    await say(speechRecognizer, '내일 장보기', false);

    // Then
    expect(screen.getByTestId('interim')).toHaveTextContent('내일 장보기');
    expect(onRender).not.toHaveBeenCalled();
  });

  it('기기 인식과 녹음 파일 저장으로 시작하고 말을 끝내도 알아서 끝나지 않는다', async () => {
    // Given
    const { speechRecognizer } = await renderRecording();

    // When
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');
    await act(async () => speechRecognizer.emit({ type: 'volume', level: 0 }));
    await act(async () => jest.advanceTimersByTimeAsync(10_000));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'note',
        isOnDevice: true,
        recordingDirectory: expect.stringContaining('voice-notes'),
      }),
    );
    expect(screen.getByTestId('status')).toHaveTextContent('listening');
  });

  it('확정한 문장을 기기 초안에 저장해 앱이 꺼져도 글자가 남는다', async () => {
    // Given
    const { speechRecognizer, di } = await renderRecording();
    await start(speechRecognizer);

    // When
    await say(speechRecognizer, '첫 문장.');
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(
      di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences.map(({ text }) => text),
    ).toEqual(['첫 문장.']);
  });

  it('일시정지하면 인식기를 멈추고 초안을 바로 저장하며 이어 들으면 다시 시작한다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, di } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '멈추기 전 말', false);

    // When
    await user.press(screen.getByRole('button', { name: 'pause' }));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences).toHaveLength(1);

    // When
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await user.press(screen.getByRole('button', { name: 'resume' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('status')).toHaveTextContent('listening');
  });

  it('끝내면 글자와 녹음 조각을 저장한 뒤 초안 id로 넘긴다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, di, onFinished } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () =>
      speechRecognizer.emit({ type: 'recording-saved', uri: 'file:///missing/recording_a.wav' }),
    );
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    await waitFor(() => expect(onFinished).toHaveBeenCalledWith(draftId));
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences).toHaveLength(1);
  });

  it('일시정지 직후 끝내도 녹음 파일이 올 때까지 기다렸다가 조각을 남긴다', async () => {
    // Given
    const user = userEvent.setup();
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const { speechRecognizer, di, onFinished } = await renderRecording({ files });
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'pause' }));

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));

    // Then
    expect(onFinished).not.toHaveBeenCalled();

    // When
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    await waitFor(() => expect(onFinished).toHaveBeenCalledWith(draftId));
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1);
  });

  it('멈춘 뒤 온 소리는 타이머를 기다리지 않고 초안에 적어, 뒤로 간 앱이 꺼져도 남는다', async () => {
    // Given
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const { speechRecognizer, di } = await renderRecording({ files });
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');
    await userEvent.press(screen.getByRole('button', { name: 'pause' }));

    // When
    jest.clearAllTimers();
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1);
  });

  it('끝낼 때 인식기가 final 대신 client로 답해도 듣던 글자까지 초안에 남겨 넘긴다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, di, onFinished } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');
    await say(speechRecognizer, '두 번째 문장', false);

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await act(async () => jest.advanceTimersByTimeAsync(0));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(
      di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences.map(({ text }) => text),
    ).toEqual(['첫 문장.', '두 번째 문장']);
  });

  it('일시정지 뒤 인식기가 client로 답해도 실패가 아니고 들은 글자를 그대로 둔다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장', false);

    // When
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(screen.getByTestId('captions')).toHaveTextContent('첫 문장');
  });

  it('녹음 파일을 쓰지 않은 구간(Android 12 이하)은 기다리지 않고 글자를 넘긴다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onFinished } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'pause' }));

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  });

  it('녹음 파일이 끝내 오지 않아도 글자는 넘긴다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onFinished } = await renderRecording();
    await start(speechRecognizer);
    await act(async () =>
      speechRecognizer.emit({ type: 'recording-started', uri: 'file:///recording_a.wav' }),
    );
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await user.press(screen.getByRole('button', { name: 'finish' }));

    // When
    await act(async () => jest.advanceTimersByTimeAsync(3_100));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  });

  it('한 번의 길이 한도에 닿으면 멈추고 알린다', async () => {
    // Given
    const { speechRecognizer, onLimitReached } = await renderRecording({ maxSeconds: 3 });
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');

    // When
    await act(async () => jest.advanceTimersByTimeAsync(3_100));

    // Then
    expect(onLimitReached).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(speechRecognizer.stop).toHaveBeenCalled();
  });

  it('들은 글자 없이 끝내면 초안을 남기지 않고 알린다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, di, onEmpty } = await renderRecording();
    await start(speechRecognizer);

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    await waitFor(() => expect(onEmpty).toHaveBeenCalledTimes(1));
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
  });

  it('빠른 말하기에서 넘어온 초안은 글자와 시간을 이어 듣고 진입 경로를 남긴다', async () => {
    // Given
    const speechRecognizer = createSpeechRecognizerStub();
    const analytics = createAnalyticsStub();
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake().ports, analytics, logger },
    });
    const seed = createSpokenVoiceNote({
      draftId: 'seed-1',
      durationMs: 90_000,
      recordings: [],
      sentences: [createVoiceNoteSentence({ text: '앞에서 한 말.', startMs: 0, endMs: 90_000 })],
    });
    di.voiceNoteDraftRepository.save(ACCOUNT_ID, seed);
    await renderScreen(
      <RecordingProbe
        seedDraftId="seed-1"
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={jest.fn()}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );

    // When
    await start(speechRecognizer);
    await say(speechRecognizer, '이어서 한 말.');
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      'voice_capture_started',
      expect.objectContaining({ mode: 'note', entry: 'quick_voice_upgrade' }),
    );
    expect(screen.getByTestId('draft-id')).toHaveTextContent('seed-1');
    const saved = di.voiceNoteDraftRepository.find(ACCOUNT_ID, 'seed-1');
    expect(saved?.sentences.map(({ text }) => text)).toEqual(['앞에서 한 말.', '이어서 한 말.']);
    expect(saved?.sentences[1]?.startMs).toBeGreaterThanOrEqual(90_000);
  });

  it('말한 내용은 분석에 싣지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics } = await renderRecording();
    await start(speechRecognizer);

    // When
    await say(speechRecognizer, '비밀스러운 회의 내용.');
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(JSON.stringify(analytics.trackEvent.mock.calls)).not.toContain('회의');
  });

  it('Android에 언어 모델이 없으면 받을지 묻고 거절해도 네트워크 인식으로 시작한다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics } = await renderRecording({
      canDownloadOnDeviceModel: true,
    });

    // When
    await user.press(screen.getByRole('button', { name: 'start' }));
    await user.press(await screen.findByRole('button', { name: '나중에' }));

    // Then
    await waitFor(() =>
      expect(speechRecognizer.start).toHaveBeenCalledWith(
        expect.objectContaining({ isOnDevice: false }),
      ),
    );
    expect(speechRecognizer.requestOfflineModel).not.toHaveBeenCalled();
    expect(analytics.trackEvent).toHaveBeenCalledWith('voice_offline_model_requested', {
      locale: 'ko-KR',
      result: 'declined',
    });
  });

  it('받기를 거절하면 이 사용자의 그 언어로 기억한다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    await renderRecording({ canDownloadOnDeviceModel: true, offlineModelDeclines });

    // When
    await user.press(screen.getByRole('button', { name: 'start' }));
    await user.press(await screen.findByRole('button', { name: '나중에' }));

    // Then
    await waitFor(() => expect(offlineModelDeclines.hasDeclined('ko-KR')).toBe(true));
  });

  it('받기를 묻는 중에 화면이 내려가면 거절로 기억하지 않고 듣지도 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    const { speechRecognizer } = await renderRecording({
      canDownloadOnDeviceModel: true,
      offlineModelDeclines,
    });
    await user.press(screen.getByRole('button', { name: 'start' }));
    await screen.findByText('나중에');

    // When
    await screen.unmount();
    await act(async () => undefined);

    // Then
    expect(offlineModelDeclines.hasDeclined('ko-KR')).toBe(false);
    expect(speechRecognizer.start).not.toHaveBeenCalled();
  });

  it.each(['dialog-opened', 'unavailable', 'scheduled'] as const)(
    '받기를 고른 뒤 결과가 %s이면 다음 녹음에 다시 묻지 않는다',
    async (result) => {
      // Given
      const offlineModelDeclines = createOfflineModelDeclines();
      const { speechRecognizer } = await renderRecording({
        canDownloadOnDeviceModel: true,
        offlineModelDeclines,
      });
      speechRecognizer.requestOfflineModel.mockResolvedValue(result);

      // When
      await userEvent.press(screen.getByRole('button', { name: 'start' }));
      await userEvent.press(await screen.findByRole('button', { name: '받기' }));

      // Then
      await waitFor(() => expect(offlineModelDeclines.hasDeclined('ko-KR')).toBe(true));
    },
  );

  it('받기가 끝났으면 거절로 기억하지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    const { speechRecognizer } = await renderRecording({
      canDownloadOnDeviceModel: true,
      offlineModelDeclines,
    });
    speechRecognizer.requestOfflineModel.mockResolvedValue('downloaded');

    // When
    await user.press(screen.getByRole('button', { name: 'start' }));
    await user.press(await screen.findByRole('button', { name: '받기' }));

    // Then
    await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    expect(offlineModelDeclines.hasDeclined('ko-KR')).toBe(false);
  });

  it('이미 거절한 언어는 묻지 않고 바로 네트워크 인식으로 시작한다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    offlineModelDeclines.saveDeclined('ko-KR');
    const { speechRecognizer } = await renderRecording({
      canDownloadOnDeviceModel: true,
      offlineModelDeclines,
    });

    // When
    await user.press(screen.getByRole('button', { name: 'start' }));

    // Then
    await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('나중에')).toBeNull();
  });

  it('다른 언어를 거절했어도 이 언어는 한 번 묻는다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    offlineModelDeclines.saveDeclined('en-US');
    await renderRecording({ canDownloadOnDeviceModel: true, offlineModelDeclines });

    // When
    await user.press(screen.getByRole('button', { name: 'start' }));

    // Then
    expect(await screen.findByText('나중에')).toBeTruthy();
  });

  it('화면이 사라지면 구독을 풀고 듣던 세션을 끊는다', async () => {
    // Given
    const speechRecognizer = createSpeechRecognizerStub();
    const { unmount } = await renderScreen(
      <RecordingProbe
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={jest.fn()}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      {
        di: createTestDi({ ports: { speechRecognizer, logger } }),
        withOverlay: true,
      },
    );
    await start(speechRecognizer);

    // When
    await act(async () => unmount());

    // Then
    expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('끝내서 넘긴 뒤에는 들은 글자 없음 안내와 뒤로 가기를 부르지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onEmpty, onFinished } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
    expect(onEmpty).not.toHaveBeenCalled();
  });

  it('초안을 지운 뒤 늦게 온 녹음 파일과 대기 쓰기가 초안을 되살리지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const { speechRecognizer, di } = await renderRecording({ files });
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');

    // When
    await user.press(screen.getByRole('button', { name: 'discard' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
  });

  it('이어 듣기를 눌러도 앞 구간의 end가 올 때까지 인식기를 다시 열지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'pause' }));

    // When
    await user.press(screen.getByRole('button', { name: 'resume' }));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledTimes(1);

    // When
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
  });

  it('end가 끝내 오지 않아도 잠시 뒤 이어 듣는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await user.press(screen.getByRole('button', { name: 'resume' }));

    // When
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
  });

  it('파일이 뒤바뀌어 와도 파일마다 그 구간의 시작 시각을 붙이고 시각 순서로 저장한다', async () => {
    // Given
    const user = userEvent.setup();
    const files = createLocalFileSystemFake();
    const first = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const second = files.addFile(RECORDING_DIRECTORY, 'recording_b.wav');
    const { speechRecognizer, di, onFinished } = await renderRecording({ files });
    await user.press(screen.getByRole('button', { name: 'start' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: first }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    await say(speechRecognizer, '첫 문장.');
    await act(async () => jest.advanceTimersByTimeAsync(5_000));
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await user.press(screen.getByRole('button', { name: 'resume' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: second }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // When
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: second }));
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: first }));
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    const draftId = screen.getByTestId('draft-id').props.children;
    const recordings = di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings ?? [];
    expect(recordings.map(({ fileName }) => fileName)).toEqual([
      `${draftId}-1.wav`,
      `${draftId}-0.wav`,
    ]);
    expect(recordings[0]?.startMs).toBe(0);
    expect(recordings[1]?.startMs).toBeGreaterThanOrEqual(5_000);
  });

  it('기다리는 시간을 넘긴 녹음 파일도 화면이 내려간 뒤 초안에 더한다', async () => {
    // Given
    const user = userEvent.setup();
    const speechRecognizer = createSpeechRecognizerStub();
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake(files).ports, logger },
    });
    const onFinished = jest.fn();
    const { unmount } = await renderScreen(
      <RecordingProbe
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={onFinished}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await act(async () => jest.advanceTimersByTimeAsync(3_100));
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    const draftId = onFinished.mock.calls[0]?.[0];

    // When
    await act(async () => unmount());
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

    // Then
    await waitFor(() =>
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1),
    );
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  describe('시작을 준비하는 사이 화면이 내려가거나 초안을 지우면', () => {
    const NO_MODEL = {
      isAvailable: true,
      canRecognizeOnDevice: false,
      canDownloadOnDeviceModel: true,
      canSaveRecording: true,
      canContinue: true,
    };

    const renderStartingProbe = async () => {
      const speechRecognizer = createSpeechRecognizerStub();
      const capabilities = Promise.withResolvers<typeof NO_MODEL>();
      speechRecognizer.getCapabilities.mockReturnValue(capabilities.promise);
      const probe = (
        <RecordingProbe
          maxSeconds={null}
          onLimitReached={jest.fn()}
          onFinished={jest.fn()}
          onEmpty={jest.fn()}
          onNoSpace={jest.fn()}
        />
      );
      const { rerender } = await renderScreen(<OverlayProvider>{probe}</OverlayProvider>, {
        di: createTestDi({ ports: { speechRecognizer, logger } }),
      });
      await userEvent.press(screen.getByRole('button', { name: 'start' }));
      return {
        speechRecognizer,
        capabilities,
        leaveScreen: () => rerender(<OverlayProvider>{null}</OverlayProvider>),
      };
    };

    it('화면이 내려갔으면 모델을 받을지 묻지 않고 인식기도 시작하지 않는다', async () => {
      // Given
      const { speechRecognizer, capabilities, leaveScreen } = await renderStartingProbe();
      await act(async () => leaveScreen());

      // When
      await act(async () => capabilities.resolve(NO_MODEL));

      // Then
      expect(screen.queryByText('나중에')).toBeNull();
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });

    it('받기를 고른 뒤 결과를 기다리는 사이 화면이 내려갔으면 안내를 띄우지 않는다', async () => {
      // Given
      const { speechRecognizer, capabilities, leaveScreen } = await renderStartingProbe();
      const offlineModel = Promise.withResolvers<'scheduled'>();
      speechRecognizer.requestOfflineModel.mockReturnValue(offlineModel.promise);
      await act(async () => capabilities.resolve(NO_MODEL));
      await userEvent.press(await screen.findByRole('button', { name: '받기' }));
      await act(async () => leaveScreen());

      // When
      await act(async () => offlineModel.resolve('scheduled'));

      // Then
      expect(screen.queryByText('다 받을 때까지는 인터넷 연결이 필요해요')).toBeNull();
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });

    it('모델이 있는 기기도 화면이 내려갔으면 인식기를 시작하지 않는다', async () => {
      // Given
      const { speechRecognizer, capabilities, leaveScreen } = await renderStartingProbe();
      await act(async () => leaveScreen());

      // When
      await act(async () => capabilities.resolve({ ...NO_MODEL, canDownloadOnDeviceModel: false }));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });

    it('닫아서 초안을 지웠으면 화면이 내려가기 전이어도 인식기를 시작하지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, capabilities } = await renderStartingProbe();
      await user.press(screen.getByRole('button', { name: 'discard' }));

      // When
      await act(async () => capabilities.resolve({ ...NO_MODEL, canDownloadOnDeviceModel: false }));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });
  });

  it('끝내는 동안 화면이 내려가면 글자는 저장하되 결과 화면으로 끌어오지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const speechRecognizer = createSpeechRecognizerStub();
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake().ports, logger },
    });
    const onFinished = jest.fn();
    const { unmount } = await renderScreen(
      <RecordingProbe
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={onFinished}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );
    await start(speechRecognizer);
    await act(async () =>
      speechRecognizer.emit({ type: 'recording-started', uri: 'file:///recording_a.wav' }),
    );
    await say(speechRecognizer, '첫 문장.');
    const draftId = screen.getByTestId('draft-id').props.children;
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // When
    await act(async () => unmount());
    await act(async () => jest.advanceTimersByTimeAsync(3_100));

    // Then
    expect(onFinished).not.toHaveBeenCalled();
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences).toHaveLength(1);
  });

  it('화면이 내려간 뒤 새 녹음의 파일이 와도 옛 초안으로 가져오지 않고 자기 파일만 받는다', async () => {
    // Given
    const user = userEvent.setup();
    // 앞 녹음의 파일을 기다리는 동안 새 녹음이 시작됐다
    const speechRecognizer = createSpeechRecognizerStub();
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const newRecordingUri = files.addFile(RECORDING_DIRECTORY, 'recording_new.wav');
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake(files).ports, logger },
    });
    const onFinished = jest.fn();
    const { unmount } = await renderScreen(
      <RecordingProbe
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={onFinished}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await act(async () => jest.advanceTimersByTimeAsync(3_100));
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    const draftId = onFinished.mock.calls[0]?.[0];
    await act(async () => unmount());

    // When
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: newRecordingUri }));

    // Then
    expect(files.hasFile(RECORDING_DIRECTORY, 'recording_new.wav')).toBe(true);
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toEqual([]);
    expect(speechRecognizer.getListenerCount()).toBe(1);

    // When
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

    // Then
    await waitFor(() =>
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1),
    );
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  describe('화면을 떠난 뒤 늦게 온 녹음 파일', () => {
    const renderListening = async () => {
      const speechRecognizer = createSpeechRecognizerStub();
      const files = createLocalFileSystemFake();
      const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
      const di = createTestDi({
        ports: { speechRecognizer, ...createVoiceNoteStorageFake(files).ports, logger },
      });
      const { unmount } = await renderScreen(
        <RecordingProbe
          maxSeconds={null}
          onLimitReached={jest.fn()}
          onFinished={jest.fn()}
          onEmpty={jest.fn()}
          onNoSpace={jest.fn()}
        />,
        { di, withOverlay: true },
      );
      await start(speechRecognizer);
      await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
      await say(speechRecognizer, '첫 문장.');
      const draftId = screen.getByTestId('draft-id').props.children;
      return { speechRecognizer, files, uri, di, unmount, draftId };
    };

    it('지운 초안의 파일은 받는 즉시 지운다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, files, uri } = await renderListening();
      await user.press(screen.getByRole('button', { name: 'discard' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

      // Then
      expect(files.hasFile(RECORDING_DIRECTORY, 'recording_a.wav')).toBe(false);
    });

    it('지우고 화면까지 내려간 뒤에 온 파일도 지우고 구독을 푼다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, files, uri, di, unmount } = await renderListening();
      await user.press(screen.getByRole('button', { name: 'discard' }));
      await act(async () => unmount());

      // When
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));

      // Then
      expect(files.hasFile(RECORDING_DIRECTORY, 'recording_a.wav')).toBe(false);
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
      expect(speechRecognizer.getListenerCount()).toBe(0);
    });

    it('끝내지 않고 떠났어도 초안이 남아 있으면 파일을 그 초안에 더한다', async () => {
      // Given
      // 스와이프로 나가 듣던 세션이 끊겼다
      const { speechRecognizer, uri, di, unmount, draftId } = await renderListening();
      await act(async () => unmount());

      // When
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
      await act(async () => jest.advanceTimersByTimeAsync(2_000));

      // Then
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1);
      expect(speechRecognizer.getListenerCount()).toBe(0);
    });

    it('파일이 끝내 오지 않으면 30초 뒤 구독을 푼다', async () => {
      // Given
      const { speechRecognizer, unmount } = await renderListening();
      await act(async () => unmount());

      // When
      await act(async () => jest.advanceTimersByTimeAsync(30_100));

      // Then
      expect(speechRecognizer.getListenerCount()).toBe(0);
    });
  });

  it('인식기가 실패하면 듣던 글자까지 초안에 바로 저장한다', async () => {
    // Given
    const { speechRecognizer, di } = await renderRecording();
    await start(speechRecognizer);
    await say(speechRecognizer, '실패 전에 한 말', false);

    // When
    await act(async () => speechRecognizer.emit({ type: 'error', code: 'audio-capture' }));

    // Then
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(screen.getByTestId('status')).toHaveTextContent('failed');
    expect(
      di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences.map(({ text }) => text),
    ).toEqual(['실패 전에 한 말']);
  });

  it('화면이 내려간 뒤에도 기다리던 초안 쓰기가 끝나 글자가 남는다', async () => {
    // Given
    const speechRecognizer = createSpeechRecognizerStub();
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake().ports, logger },
    });
    const { unmount } = await renderScreen(
      <RecordingProbe
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={jest.fn()}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );
    await start(speechRecognizer);
    await say(speechRecognizer, '앱을 떠나기 전 말.');
    const draftId = screen.getByTestId('draft-id').props.children;
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)).toBeNull();

    // When
    await act(async () => unmount());
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.sentences).toHaveLength(1);
  });

  it('앱을 다시 열어 저장된 초안으로 들어오면 글자를 보여 주고 시간 뒤로 이어 쓴다', async () => {
    // Given
    // 앞 세션이 저장한 초안이 기기에 있다
    const speechRecognizer = createSpeechRecognizerStub();
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake().ports, logger },
    });
    di.voiceNoteDraftRepository.save(
      ACCOUNT_ID,
      createSpokenVoiceNote({
        draftId: 'restored-1',
        durationMs: 40_000,
        recordings: [],
        sentences: [createVoiceNoteSentence({ text: '복원된 말.', startMs: 0, endMs: 40_000 })],
      }),
    );

    // When
    await renderScreen(
      <RecordingProbe
        seedDraftId="restored-1"
        maxSeconds={null}
        onLimitReached={jest.fn()}
        onFinished={jest.fn()}
        onEmpty={jest.fn()}
        onNoSpace={jest.fn()}
      />,
      { di, withOverlay: true },
    );

    // Then
    expect(screen.getByTestId('captions')).toHaveTextContent('복원된 말.');

    // When
    await start(speechRecognizer);
    await say(speechRecognizer, '이어 한 말.');
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    const saved = di.voiceNoteDraftRepository.find(ACCOUNT_ID, 'restored-1');
    expect(saved?.sentences.map(({ text }) => text)).toEqual(['복원된 말.', '이어 한 말.']);
    expect(saved?.sentences[1]?.startMs).toBeGreaterThanOrEqual(40_000);
  });

  it('저장 공간이 모자라 파일을 옮기지 못해도 글자는 넘기고 조각만 빠진다', async () => {
    // Given
    const user = userEvent.setup();
    const files = createLocalFileSystemFake();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const { speechRecognizer, di, onFinished } = await renderRecording({ files });
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
    await say(speechRecognizer, '첫 문장.');
    files.failNextMove(new Error('no space left'));

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    const draftId = screen.getByTestId('draft-id').props.children;
    const saved = di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId);
    expect(saved?.sentences).toHaveLength(1);
    expect(saved?.recordings).toEqual([]);
  });

  it('저장 공간이 차 글자를 쓰지 못하면 마이크를 끄고, 마지막 소리 조각을 지운 자리에 글자를 남긴다', async () => {
    // Given
    const files = createLocalFileSystemFake();
    const offlineModelDeclines = createOfflineModelDeclines();
    const { draftStorage } = offlineModelDeclines;
    const { speechRecognizer, di } = await renderRecording({ files, offlineModelDeclines });
    const writeDraft = draftStorage.set.getMockImplementation();
    const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    draftStorage.set.mockImplementation((key, value) => {
      if (files.listFiles(RECORDING_DIRECTORY).length > 0) {
        throw new Error('disk full');
      }
      writeDraft?.(key, value);
    });
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));

    // When
    await say(speechRecognizer, '꼭 남아야 하는 말');
    await act(async () => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('status')).toHaveTextContent('paused');

    // When
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await act(async () => jest.advanceTimersByTimeAsync(5_000));

    // Then
    const [note] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
    expect(note?.sentences.map(({ text }) => text)).toEqual(['꼭 남아야 하는 말']);
    expect(note?.recordings).toEqual([]);
    expect(files.listFiles(RECORDING_DIRECTORY)).toEqual([]);
    expect(speechRecognizer.abort).not.toHaveBeenCalled();
  });

  it('끝내다 저장하지 못한 글자는 화면에 남고, 자리가 생긴 뒤 다시 저장하면 이어서 끝낸다', async () => {
    // Given
    const user = userEvent.setup();
    const offlineModelDeclines = createOfflineModelDeclines();
    const { draftStorage } = offlineModelDeclines;
    const { speechRecognizer, di, onFinished } = await renderRecording({ offlineModelDeclines });
    const writeDraft = draftStorage.set.getMockImplementation();
    await start(speechRecognizer);
    await say(speechRecognizer, '꼭 남아야 하는 말');
    draftStorage.set.mockImplementation(() => {
      throw new Error('disk full');
    });
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await waitFor(() => expect(screen.getByTestId('unsaved')).toHaveTextContent('true'));
    expect(onFinished).not.toHaveBeenCalled();
    expect(screen.getByTestId('captions')).toHaveTextContent('꼭 남아야 하는 말');

    // When
    draftStorage.set.mockImplementation((key, value) => writeDraft?.(key, value));
    await user.press(screen.getByTestId('save-again'));

    // Then
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('unsaved')).toHaveTextContent('false');
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)[0]?.sentences).toHaveLength(1);
  });

  it('녹음 폴더를 만들지 못하면 파일 없이 글자만 받으며 듣는다', async () => {
    // Given
    const files = createLocalFileSystemFake();
    const { speechRecognizer } = await renderRecording({ files });
    files.failNextEnsureDirectory(new Error('no space left'));

    // When
    await start(speechRecognizer);

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({ recordingDirectory: null }),
    );
    expect(screen.getByTestId('status')).toHaveTextContent('listening');
  });

  describe('앞 녹음의 파일을 기다리는 사이 녹음 화면을 다시 열면', () => {
    it('늦게 온 앞 녹음의 파일은 앞 초안에만 한 번 옮기고 새 녹음은 그 파일을 옮기려 하지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const speechRecognizer = createSpeechRecognizerStub();
      const files = createLocalFileSystemFake();
      const uri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
      const di = createTestDi({
        ports: { speechRecognizer, ...createVoiceNoteStorageFake(files).ports, logger },
      });
      const probe = (
        <OverlayProvider>
          <RecordingProbe
            maxSeconds={null}
            onLimitReached={jest.fn()}
            onFinished={jest.fn()}
            onEmpty={jest.fn()}
            onNoSpace={jest.fn()}
          />
        </OverlayProvider>
      );
      const first = await renderScreen(probe, { di });
      await start(speechRecognizer);
      await act(async () => speechRecognizer.emit({ type: 'recording-started', uri }));
      await say(speechRecognizer, '첫 문장.');
      await user.press(screen.getByRole('button', { name: 'pause' }));
      const firstDraftId = screen.getByTestId('draft-id').props.children;
      await act(async () => first.unmount());
      await renderScreen(probe, { di });
      await start(speechRecognizer);
      await say(speechRecognizer, '둘째 녹음.');
      const secondDraftId = screen.getByTestId('draft-id').props.children;

      // When
      await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri }));
      await act(async () => jest.advanceTimersByTimeAsync(5_000));

      // Then
      expect(files.hasFile(RECORDING_DIRECTORY, `${firstDraftId}-0.wav`)).toBe(true);
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, firstDraftId)?.recordings).toHaveLength(
        1,
      );
      expect(files.hasFile(RECORDING_DIRECTORY, `${secondDraftId}-0.wav`)).toBe(false);
      expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, secondDraftId)?.recordings).toEqual([]);
      expect(
        logger.warn.mock.calls.filter(([event]) => event === 'voice.recording.save-failed'),
      ).toHaveLength(0);
    });
  });

  it('기능 확인이 실패해 멈춘 뒤 이어 들은 녹음이 들은 글자 없이 끝나도 초안을 남기지 않고 알린다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, di, onEmpty } = await renderRecording();
    // 첫 확인은 모델 제안이 읽고, 듣기를 여는 둘째 확인이 실패한다
    speechRecognizer.getCapabilities
      .mockResolvedValueOnce({
        isAvailable: true,
        canRecognizeOnDevice: true,
        canDownloadOnDeviceModel: false,
        canSaveRecording: true,
        canContinue: true,
      })
      .mockRejectedValueOnce(new Error('native'));
    await user.press(screen.getByRole('button', { name: 'start' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('failed'));
    await user.press(screen.getByRole('button', { name: 'resume' }));
    await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
    expect(onEmpty).toHaveBeenCalledTimes(1);
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toEqual([]);
  });

  it('StrictMode·Fast Refresh처럼 상태는 남고 effect만 다시 돌아도 화면이 받은 녹음 파일을 한 번만 옮기고 내려간 뒤 늦은 파일도 초안에 더한다', async () => {
    // Given
    const user = userEvent.setup();
    const speechRecognizer = createSpeechRecognizerStub();
    const files = createLocalFileSystemFake();
    const firstUri = files.addFile(RECORDING_DIRECTORY, 'recording_a.wav');
    const secondUri = files.addFile(RECORDING_DIRECTORY, 'recording_b.wav');
    const di = createTestDi({
      ports: { speechRecognizer, ...createVoiceNoteStorageFake(files).ports, logger },
    });
    const probe = (
      <OverlayProvider>
        <RecordingProbe
          maxSeconds={null}
          onLimitReached={jest.fn()}
          onFinished={jest.fn()}
          onEmpty={jest.fn()}
          onNoSpace={jest.fn()}
        />
      </OverlayProvider>
    );
    // 이 테스트 렌더러는 StrictMode의 effect 재실행을 하지 않아, 같은 일을 하는 Activity로 effect를 정리했다 다시 건다
    const { rerender, unmount } = await renderScreen(<Activity mode="visible">{probe}</Activity>, {
      di,
    });
    await rerender(<Activity mode="hidden">{probe}</Activity>);
    await rerender(<Activity mode="visible">{probe}</Activity>);
    await start(speechRecognizer);
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: firstUri }));
    await say(speechRecognizer, '첫 문장.');
    const draftId = screen.getByTestId('draft-id').props.children;

    // When
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: firstUri }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(1);
    expect(
      logger.warn.mock.calls.filter(([event]) => event === 'voice.recording.save-failed'),
    ).toHaveLength(0);
    expect(
      logger.info.mock.calls.filter(([event]) => event === 'voice.recording.shared-source-skipped'),
    ).toHaveLength(0);

    // When
    await user.press(screen.getByRole('button', { name: 'resume' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    await act(async () => speechRecognizer.emit({ type: 'recording-started', uri: secondUri }));
    await act(async () => unmount());
    await act(async () => speechRecognizer.emit({ type: 'recording-saved', uri: secondUri }));
    await act(async () => jest.advanceTimersByTimeAsync(2_000));

    // Then
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, draftId)?.recordings).toHaveLength(2);
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });
});
