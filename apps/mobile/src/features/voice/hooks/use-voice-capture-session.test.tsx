import '@src/shared/i18n/init';
import { Text } from '@src/shared/ui';
import {
  createAnalyticsStub,
  createAppLifecycleGatewayStub,
  createErrorReporterStub,
  createAppLoggerStub,
  createSpeechRecognizerStub,
  createTestDi,
  getTrackedEvents,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Activity } from 'react';
import { Pressable } from 'react-native';

import { createSpeechCapabilities } from '../__tests__/voice.fixtures';
import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { VOICE_PREPARING_TIMEOUT_MS } from '../constants/voice.constants';
import { useVoiceCaptureSession } from './use-voice-capture-session';
import { useVoiceCaptureState } from './use-voice-capture-state';

/** 모델이 말소리로 보는 음량 기준보다 크다 */
const SPEAKING_LEVEL = 0.5;

let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

function SessionProbe({
  onCaptured,
  mode = 'quick',
  maxSeconds = null,
  onLimitReached,
  canOpen,
}: {
  onCaptured: (transcript: string) => Promise<void> | void;
  mode?: 'quick' | 'note';
  maxSeconds?: number | null;
  onLimitReached?: () => void;
  canOpen?: () => boolean;
}) {
  const [capture, session] = useVoiceCaptureSession({
    entry: 'add_todo_sheet',
    mode,
    maxSeconds,
    onLimitReached,
    onCaptured,
  });
  const status = useVoiceCaptureState(capture.store, (state) => state.status);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="begin"
        onPress={() =>
          session.begin({
            locale: 'ko-KR',
            hintWords: ['기획팀'],
            recordingDirectory: null,
            canOpen,
          })
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="begin-without-waiting"
        onPress={() => {
          session
            .begin({ locale: 'ko-KR', hintWords: [], recordingDirectory: null })
            .catch(jest.fn());
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="change-locale-without-waiting"
        onPress={() => {
          session.changeLocale('en-US').catch(jest.fn());
        }}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="finish" onPress={session.finish} />
      <Pressable accessibilityRole="button" accessibilityLabel="pause" onPress={session.pause} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="interrupt"
        onPress={session.interrupt}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="resume" onPress={session.resume} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="change-locale"
        onPress={() => session.changeLocale('en-US')}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="cancel" onPress={session.cancel} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="hand-off"
        onPress={session.handOff}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="hand-over-again"
        onPress={session.handOverAgain}
      />
      <Text testID="status">{status}</Text>
    </>
  );
}

async function renderSession({
  mode,
  maxSeconds,
  onLimitReached,
  canOpen,
}: {
  mode?: 'quick' | 'note';
  maxSeconds?: number | null;
  onLimitReached?: () => void;
  canOpen?: () => boolean;
} = {}) {
  const speechRecognizer = createSpeechRecognizerStub();
  const appLifecycle = createAppLifecycleGatewayStub();
  const analytics = createAnalyticsStub();
  const errorReporter = createErrorReporterStub();
  const onCaptured = jest.fn();
  const di = createTestDi({
    ports: { speechRecognizer, appLifecycle, analytics, logger, errorReporter },
  });
  const { unmount } = await renderScreen(
    <SessionProbe
      onCaptured={onCaptured}
      mode={mode}
      maxSeconds={maxSeconds}
      onLimitReached={onLimitReached}
      canOpen={canOpen}
    />,
    { di },
  );
  return { speechRecognizer, appLifecycle, analytics, errorReporter, onCaptured, unmount, di };
}

describe('useVoiceCaptureSession', () => {
  it('기기 인식이 가능하면 기기 인식으로 시작한다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderSession();

    // When
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'quick',
        isOnDevice: true,
        hintWords: expect.arrayContaining(['기획팀']),
      }),
    );
    expect(screen.getByTestId('status')).toHaveTextContent('listening');
  });

  it('다 말했어요를 누르면 모은 글자를 한 번만 넘기고 말한 내용은 분석에 싣지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics, onCaptured } = await renderSession();
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    await act(async () =>
      speechRecognizer.emit({
        type: 'result',
        transcript: '내일 장보기',
        isFinal: true,
        segments: [],
      }),
    );

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    expect(onCaptured).toHaveBeenCalledTimes(1);
    expect(onCaptured).toHaveBeenCalledWith('내일 장보기');
    expect(JSON.stringify(analytics.trackEvent.mock.calls)).not.toContain('장보기');
  });

  it('넘기지 못한 글자는 들고 있다가 다시 넘기고, 넘긴 뒤에는 또 넘기지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onCaptured } = await renderSession();
    onCaptured.mockRejectedValueOnce(new Error('기기에 자리가 없다'));
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    await act(async () =>
      speechRecognizer.emit({
        type: 'result',
        transcript: '내일 장보기',
        isFinal: true,
        segments: [],
      }),
    );
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    expect(screen.getByTestId('status')).toHaveTextContent('captured');

    // When
    await user.press(screen.getByRole('button', { name: 'hand-over-again' }));
    await user.press(screen.getByRole('button', { name: 'hand-over-again' }));

    // Then
    expect(onCaptured.mock.calls).toEqual([['내일 장보기'], ['내일 장보기']]);
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
  });

  describe('자동 마무리', () => {
    const SAMPLE_MS = 50;
    const LOUD = 0.6;

    setupFakeTimersPerTest();

    const startSpeaking = async () => {
      const session = await renderSession();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      return session;
    };

    const hearText = (
      speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
      transcript: string,
    ) =>
      act(async () => {
        speechRecognizer.emit({ type: 'result', transcript, isFinal: false, segments: [] });
      });

    const hearVolume = (
      speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
      durationMs: number,
    ) =>
      act(async () => {
        for (let elapsed = 0; elapsed < durationMs; elapsed += SAMPLE_MS) {
          jest.advanceTimersByTime(SAMPLE_MS);
          speechRecognizer.emit({ type: 'volume', level: LOUD });
        }
      });

    it('주변이 시끄러워도 새 글자가 끊기면 약 4초 뒤 알아서 마무리한다', async () => {
      // Given
      const { speechRecognizer } = await startSpeaking();
      await hearText(speechRecognizer, '내일 장보기');

      // When
      await hearVolume(speechRecognizer, 4_200);

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    });

    it.each([
      { transcript: '내일 장보기', silentMs: 2_800, expected: 1 },
      { transcript: '내일 장보기 하고', silentMs: 2_800, expected: 0 },
      { transcript: '내일 장보기 하고', silentMs: 4_300, expected: 1 },
    ])(
      '"$transcript"에서 $silentMs ms 조용하면 끝낸 횟수는 $expected다',
      async ({ transcript, silentMs, expected }) => {
        // Given
        const { speechRecognizer } = await startSpeaking();
        await hearText(speechRecognizer, transcript);

        // When
        await act(async () => {
          speechRecognizer.emit({ type: 'volume', level: 0 });
        });
        await act(async () => {
          jest.advanceTimersByTime(silentMs);
        });

        // Then
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(expected);
      },
    );

    it('글자가 계속 들어오면 말하는 중이라 끊지 않는다', async () => {
      // Given
      const { speechRecognizer } = await startSpeaking();

      // When
      for (const transcript of [
        '내일',
        '내일 장보기',
        '내일 장보기 하고',
        '내일 장보기 하고 운동',
      ]) {
        await hearText(speechRecognizer, transcript);
        await hearVolume(speechRecognizer, 1_200);
      }

      // Then
      expect(speechRecognizer.stop).not.toHaveBeenCalled();
    });

    it('음량 이벤트가 끊겨도 말이 멈춘 것으로 보고 마무리한다', async () => {
      // Given
      const { speechRecognizer } = await startSpeaking();
      await hearText(speechRecognizer, '내일 장보기');
      await hearVolume(speechRecognizer, 100);

      // When
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    });
  });

  it('말이 없으면 서버로 넘기지 않고 처음으로 돌아간다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onCaptured } = await renderSession();
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // When
    await user.press(screen.getByRole('button', { name: 'finish' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(onCaptured).not.toHaveBeenCalled();
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
  });

  describe('앱이 멈춘 뒤 Android 인식기가 client로 답할 때', () => {
    const beginListening = async () => {
      const session = await renderSession();
      logger.error.mockClear();
      await userEvent.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      await act(async () =>
        session.speechRecognizer.emit({
          type: 'result',
          transcript: '내일 아침 8시에 영양제 먹기',
          isFinal: false,
          segments: [],
        }),
      );
      return session;
    };

    it('끝내기는 실패가 아니라 final 없이도 들은 글자를 넘기고 오류를 남기지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, analytics, onCaptured } = await beginListening();

      // When
      await user.press(screen.getByRole('button', { name: 'finish' }));
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(onCaptured).toHaveBeenCalledWith('내일 아침 8시에 영양제 먹기');
      expect(logger.error).not.toHaveBeenCalled();
      expect(analytics.trackEvent).not.toHaveBeenCalledWith(
        'voice_capture_failed',
        expect.anything(),
      );
    });

    it('일시정지는 멈춘 채로 있고 오류를 남기지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, analytics } = await beginListening();

      // When
      await user.press(screen.getByRole('button', { name: 'pause' }));
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(logger.error).not.toHaveBeenCalled();
      expect(analytics.trackEvent).not.toHaveBeenCalledWith(
        'voice_capture_failed',
        expect.anything(),
      );
    });

    it('일시정지 직후 이어 듣기를 눌러도 늦게 온 client가 실패로 만들지 않고 end 뒤에 다시 듣는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer } = await beginListening();
      await user.press(screen.getByRole('button', { name: 'pause' }));
      await user.press(screen.getByRole('button', { name: 'resume' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('preparing');
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('언어를 바꾸려고 구간을 닫을 때도 실패가 아니고 새 언어로 이어 듣는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer } = await beginListening();
      await user.press(screen.getByRole('button', { name: 'change-locale' }));
      await waitFor(() => expect(speechRecognizer.stop).toHaveBeenCalledTimes(1));

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ locale: 'en-US' }),
      );
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('앱이 멈춘 적 없이 듣는 중에 오는 client는 실패로 남긴다', async () => {
      // Given
      const { speechRecognizer, analytics } = await beginListening();

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('failed');
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(analytics.trackEvent).toHaveBeenCalledWith(
        'voice_capture_failed',
        expect.objectContaining({ reason: 'client' }),
      );
    });

    it('앞 구간이 끝나 새 구간을 듣는 중에 오는 client는 다시 실패로 본다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer } = await beginListening();
      await user.press(screen.getByRole('button', { name: 'change-locale' }));
      await waitFor(() => expect(speechRecognizer.stop).toHaveBeenCalledTimes(1));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('failed');
    });
  });

  describe('긴 녹음에서 인식기가 멈췄을 때', () => {
    const emit = (
      speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
      event: Parameters<typeof speechRecognizer.emit>[0],
    ) => act(async () => speechRecognizer.emit(event));

    const beginNote = async () => {
      const session = await renderSession({ mode: 'note' });
      await userEvent.press(screen.getByRole('button', { name: 'begin' }));
      await emit(session.speechRecognizer, { type: 'start' });
      return session;
    };

    it('침묵 끝에 세션이 끝나면 같은 옵션으로 몇 번이든 이어 듣고 글자를 모은다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, onCaptured } = await beginNote();
      const firstOptions = speechRecognizer.start.mock.calls[0]?.[0];
      await emit(speechRecognizer, {
        type: 'result',
        transcript: '첫 문장',
        isFinal: true,
        segments: [],
      });

      // When
      await emit(speechRecognizer, { type: 'end' });
      await emit(speechRecognizer, { type: 'start' });
      await emit(speechRecognizer, {
        type: 'result',
        transcript: '둘째 문장',
        isFinal: true,
        segments: [],
      });
      await emit(speechRecognizer, { type: 'end' });
      await emit(speechRecognizer, { type: 'start' });
      await user.press(screen.getByRole('button', { name: 'finish' }));
      await emit(speechRecognizer, { type: 'end' });

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(3);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(firstOptions);
      expect(onCaptured).toHaveBeenCalledWith('첫 문장 둘째 문장');
    });

    describe('글자 없이 말소리만 들리는 시간을 재서', () => {
      const SAMPLE_MS = 50;
      const VOICE = SPEAKING_LEVEL;
      const QUIET = 0;

      setupFakeTimersPerTest({ advanceTimers: true });

      const hearVolume = (
        speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
        level: number,
        durationMs: number,
      ) =>
        act(async () => {
          for (let elapsed = 0; elapsed < durationMs; elapsed += SAMPLE_MS) {
            jest.advanceTimersByTime(SAMPLE_MS);
            speechRecognizer.emit({ type: 'volume', level });
          }
        });

      const hearText = (
        speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>,
        transcript: string,
        isFinal = false,
      ) => emit(speechRecognizer, { type: 'result', transcript, isFinal, segments: [] });

      it.each([
        { why: '말소리가 6초 넘게 이어지면', steps: [[VOICE, 6_100]], stopCount: 1 },
        { why: '말소리가 6초에 못 미치면', steps: [[VOICE, 5_500]], stopCount: 0 },
        { why: '조용한 침묵은 아무리 길어도', steps: [[QUIET, 60_000]], stopCount: 0 },
        {
          why: '말소리가 3초에 못 미친 뒤 조용해지면',
          steps: [
            [VOICE, 2_500],
            [QUIET, 30_000],
          ],
          stopCount: 0,
        },
        {
          why: '말소리를 3초 넘게 들었어도 지금 조용하면',
          steps: [
            [VOICE, 3_500],
            [QUIET, 30_000],
          ],
          stopCount: 0,
        },
        {
          why: '조용히 오래 있다가 말소리가 3초 넘게 이어지면',
          steps: [
            [QUIET, 30_000],
            [VOICE, 3_100],
          ],
          stopCount: 1,
        },
      ])('$why 다시 여는 횟수가 $stopCount번이다', async ({ steps, stopCount }) => {
        // Given
        const { speechRecognizer } = await beginNote();

        // When
        for (const [level = QUIET, durationMs = 0] of steps) {
          await hearVolume(speechRecognizer, level, durationMs);
        }

        // Then
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(stopCount);
      });

      it('빈 구간 신호가 없어도 다시 열고 end 뒤에 같은 옵션으로 이어 듣는다', async () => {
        // Given
        const { speechRecognizer, analytics } = await beginNote();
        const firstOptions = speechRecognizer.start.mock.calls[0]?.[0];
        await hearVolume(speechRecognizer, VOICE, 6_100);

        // When
        await emit(speechRecognizer, { type: 'error', code: 'client' });
        await emit(speechRecognizer, { type: 'end' });

        // Then
        expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
        expect(speechRecognizer.start).toHaveBeenLastCalledWith(firstOptions);
        expect(screen.getByTestId('status')).toHaveTextContent('listening');
        expect(analytics.trackEvent).toHaveBeenCalledWith('voice_recognizer_stalled', {
          mode: 'note',
          on_device: true,
        });
      });

      it('다시 열 때 듣던 글자를 확정해 다음 구간 글자가 덮지 않는다', async () => {
        // Given
        const user = userEvent.setup();
        const { speechRecognizer, onCaptured } = await beginNote();
        await hearText(speechRecognizer, '듣던 말');
        await hearVolume(speechRecognizer, VOICE, 6_100);
        await emit(speechRecognizer, { type: 'end' });
        await emit(speechRecognizer, { type: 'start' });

        // When
        await hearText(speechRecognizer, '다음 말');
        await user.press(screen.getByRole('button', { name: 'finish' }));
        await emit(speechRecognizer, { type: 'end' });

        // Then
        expect(onCaptured).toHaveBeenCalledWith('듣던 말 다음 말');
      });

      it('stop에 답이 없으면 abort로 닫고 그 end 뒤에 새로 연다', async () => {
        // Given
        const { speechRecognizer } = await beginNote();
        await hearVolume(speechRecognizer, VOICE, 6_100);

        // When
        await act(async () => jest.advanceTimersByTimeAsync(1_600));
        const startCountBeforeEnd = speechRecognizer.start.mock.calls.length;
        await emit(speechRecognizer, { type: 'end' });

        // Then
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
        expect(startCountBeforeEnd).toBe(1);
        expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId('status')).toHaveTextContent('listening');
      });

      it('멈춘 구간을 닫는 사이 끝내면 마지막 글자를 3초까지 기다린 뒤에 놓는다', async () => {
        // Given
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const { speechRecognizer } = await beginNote();
        await hearText(speechRecognizer, '남길 말');
        await hearVolume(speechRecognizer, VOICE, 6_100);

        // When
        await user.press(screen.getByRole('button', { name: 'finish' }));
        await act(async () => jest.advanceTimersByTimeAsync(2_900));

        // Then
        expect(speechRecognizer.abort).not.toHaveBeenCalled();

        // When
        await act(async () => jest.advanceTimersByTimeAsync(200));

        // Then
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      });

      it('글자가 계속 오면 말소리가 길어도 다시 열지 않는다', async () => {
        // Given
        const { speechRecognizer } = await beginNote();

        // When
        for (const transcript of ['하나', '둘', '셋', '넷']) {
          await hearVolume(speechRecognizer, VOICE, 4_000);
          await hearText(speechRecognizer, transcript);
        }

        // Then
        expect(speechRecognizer.stop).not.toHaveBeenCalled();
      });

      it('시끄러운 곳에서 글자가 계속 없어도 30초 안에는 한 번만 다시 연다', async () => {
        // Given
        const { speechRecognizer } = await beginNote();
        await hearVolume(speechRecognizer, VOICE, 6_100);
        await emit(speechRecognizer, { type: 'end' });
        await emit(speechRecognizer, { type: 'start' });

        // When
        await hearVolume(speechRecognizer, VOICE, 20_000);

        // Then
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
      });

      it('다시 연 뒤 글자가 오면 인식기가 살아난 것이라 다음 멈춤은 간격 없이 다시 연다', async () => {
        // Given
        const { speechRecognizer } = await beginNote();
        await hearVolume(speechRecognizer, VOICE, 6_100);
        await emit(speechRecognizer, { type: 'end' });
        await emit(speechRecognizer, { type: 'start' });
        await hearText(speechRecognizer, '살아났어요', true);

        // When
        await hearVolume(speechRecognizer, VOICE, 6_100);

        // Then
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(2);
      });
    });
  });

  it('듣는 중에 언어를 바꾸면 바뀐 언어를 분석에 남긴다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics } = await renderSession();
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // When
    await user.press(screen.getByRole('button', { name: 'change-locale' }));

    // Then
    await waitFor(() =>
      expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_locale_changed', {
        mode: 'quick',
        locale: 'en-US',
        on_device: true,
      }),
    );
  });

  describe('한 번의 길이 한도', () => {
    setupFakeTimersPerTest({ advanceTimers: true });

    it('일시정지했다 이어 들으면 남은 시간만큼만 듣고 한도를 알린다', async () => {
      // Given
      const user = userEvent.setup();
      // 10초 한도에서 4초 듣고 멈췄다
      const onLimitReached = jest.fn();
      const { speechRecognizer } = await renderSession({ maxSeconds: 10, onLimitReached });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () => jest.advanceTimersByTimeAsync(4_000));
      await user.press(screen.getByRole('button', { name: 'pause' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await act(async () => jest.advanceTimersByTimeAsync(30_000));

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () => jest.advanceTimersByTimeAsync(5_500));

      // Then
      expect(onLimitReached).not.toHaveBeenCalled();

      // When
      await act(async () => jest.advanceTimersByTimeAsync(700));

      // Then
      expect(onLimitReached).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
    });

    it('한도 알림을 받지 않는 화면은 한도에 닿으면 바로 끝낸다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, onCaptured } = await renderSession({ maxSeconds: 3 });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () =>
        speechRecognizer.emit({ type: 'result', transcript: '한 말', isFinal: true, segments: [] }),
      );

      // When
      await act(async () => jest.advanceTimersByTimeAsync(3_100));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(onCaptured).toHaveBeenCalledWith('한 말');
    });
  });

  describe('인식기가 시작하자마자 끝날 때', () => {
    setupFakeTimersPerTest({ advanceTimers: true });

    const beginListening = async () => {
      const session = await renderSession({ mode: 'note' });
      await userEvent.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      return session;
    };

    it('400ms 안에 네 번 연달아 끝나면 다시 열지 않고 실패로 멈추되 Sentry 오류는 남기지 않는다', async () => {
      // Given
      const { speechRecognizer, analytics } = await beginListening();
      logger.error.mockClear();

      // When
      for (let count = 0; count < 4; count += 1) {
        await act(async () => speechRecognizer.emit({ type: 'end' }));
      }

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(4);
      expect(screen.getByTestId('status')).toHaveTextContent('failed');
      expect(logger.error).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(VOICE_LOG_EVENT.RECOGNIZER_UNRESPONSIVE, {
        reason: 'restart-loop',
        on_device: true,
      });
      expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_failed', {
        mode: 'note',
        reason: 'restart-loop',
      });
    });

    it('시작 신호가 오지 않으면 준비 시간이 지나 실패로 멈추되 Sentry 오류는 남기지 않는다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession({ mode: 'note' });
      logger.error.mockClear();
      await userEvent.press(screen.getByRole('button', { name: 'begin' }));

      // When
      await act(async () => jest.advanceTimersByTimeAsync(VOICE_PREPARING_TIMEOUT_MS));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('failed');
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(logger.error).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(VOICE_LOG_EVENT.RECOGNIZER_UNRESPONSIVE, {
        reason: 'preparing-timeout',
        on_device: true,
      });
      expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_failed', {
        mode: 'note',
        reason: 'preparing-timeout',
      });
    });

    it('구간 사이가 400ms 이상이면 몇 번이든 다시 연다', async () => {
      // Given
      const { speechRecognizer } = await beginListening();

      // When
      for (let count = 0; count < 8; count += 1) {
        await act(async () => jest.advanceTimersByTimeAsync(500));
        await act(async () => speechRecognizer.emit({ type: 'end' }));
      }

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(9);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
    });
  });

  describe('앱이 백그라운드로 갈 때', () => {
    it('시작 준비 중에 뒤로 가면 바로 놓고 늦은 시작 신호가 와도 듣지 않는다. 돌아와 누르면 이어 듣는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, appLifecycle } = await renderSession({ mode: 'note' });
      await user.press(screen.getByRole('button', { name: 'begin' }));

      // When
      await act(async () => appLifecycle.emit('background'));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);

      // When
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await act(async () => appLifecycle.emit('active'));
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
    });

    it('권한을 묻는 사이 이미 뒤로 갔으면 마이크를 열지 않고 돌아와 직접 이어 듣는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, appLifecycle } = await renderSession({ mode: 'note' });
      await act(async () => appLifecycle.emit('background'));
      await user.press(screen.getByRole('button', { name: 'begin' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(speechRecognizer.abort).not.toHaveBeenCalled();

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await act(async () => appLifecycle.emit('active'));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(screen.getByTestId('status')).toHaveTextContent('paused');

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
    });

    it('로그아웃 뒤 이전 화면에 남은 이어 듣기와 시작 요청은 마이크를 열지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, di } = await renderSession({ mode: 'note' });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // When
      await act(async () => di.signOutEpoch.advance());
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      await user.press(screen.getByRole('button', { name: 'begin' }));

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('status')).toHaveTextContent('idle');
    });

    it('끝내는 중에 뒤로 가면 답을 기다리지 않고 놓고 지금까지 들은 글자를 한 번만 넘긴다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, appLifecycle, onCaptured } = await renderSession();
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () =>
        speechRecognizer.emit({
          type: 'result',
          transcript: '듣던 말',
          isFinal: false,
          segments: [],
        }),
      );
      await user.press(screen.getByRole('button', { name: 'finish' }));

      // When
      await act(async () => appLifecycle.emit('background'));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(onCaptured).toHaveBeenCalledTimes(1);
      expect(onCaptured).toHaveBeenCalledWith('듣던 말');
    });

    it('듣던 구간을 멈추고 돌아와 이어 들으면 같은 옵션으로 다시 연다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, appLifecycle, analytics, errorReporter } = await renderSession({
        mode: 'note',
      });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      const firstOptions = speechRecognizer.start.mock.calls[0]?.[0];

      // When
      await act(async () => appLifecycle.emit('background'));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith({
        category: 'voice',
        message: 'capture.paused',
        data: { mode: 'note', cause: 'app-background' },
      });

      // When
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await act(async () => appLifecycle.emit('active'));
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(firstOptions);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
      expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_resumed', {
        mode: 'note',
        cause: 'app_background',
      });
    });

    it('통화로 인식기가 끊기면 들은 글자를 든 채 멈춘다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, errorReporter } = await renderSession();
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'interrupted' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith({
        category: 'voice',
        message: 'capture.paused',
        data: { mode: 'quick', cause: 'interrupted' },
      });
    });
  });

  it('기기 인식이 안 되는 언어로 바꾸면 그 언어의 네트워크 인식으로 열고 내 카테고리·할 일 이름을 인식기에 주지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderSession();
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    speechRecognizer.getCapabilities.mockResolvedValueOnce({
      isAvailable: true,
      canRecognizeOnDevice: false,
      canDownloadOnDeviceModel: true,
      canSaveRecording: true,
      canContinue: true,
    });

    // When
    await user.press(screen.getByRole('button', { name: 'change-locale' }));
    await waitFor(() => expect(speechRecognizer.stop).toHaveBeenCalledTimes(1));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(speechRecognizer.start).toHaveBeenLastCalledWith(
      expect.objectContaining({
        locale: 'en-US',
        isOnDevice: false,
        hintWords: expect.not.arrayContaining(['기획팀']),
      }),
    );
  });

  it('화면이 내려가면 구독을 먼저 풀고 인식기를 끊어 끊김 이벤트가 세션에 오지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, unmount } = await renderSession();
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));
    const listenerCountsAtAbort: number[] = [];
    speechRecognizer.abort.mockImplementation(() => {
      listenerCountsAtAbort.push(speechRecognizer.getListenerCount());
    });

    // When
    await act(async () => unmount());

    // Then
    expect(listenerCountsAtAbort).toEqual([0]);
  });

  describe('기능 확인을 기다리는 사이 화면이 내려가면', () => {
    const FULL = createSpeechCapabilities();

    it('같은 화면이 다시 붙어도 앞 준비가 마이크를 열지 않고 직접 재개할 수 있다', async () => {
      // Given
      const speechRecognizer = createSpeechRecognizerStub();
      const capabilities = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValueOnce(capabilities.promise);
      const probe = <SessionProbe mode="note" onCaptured={jest.fn()} />;
      const { rerender } = await renderScreen(<Activity mode="visible">{probe}</Activity>, {
        di: createTestDi({ ports: { speechRecognizer, logger } }),
      });
      await userEvent.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await rerender(<Activity mode="hidden">{probe}</Activity>);
      await rerender(<Activity mode="visible">{probe}</Activity>);

      // When
      await act(async () => capabilities.resolve(FULL));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(screen.getByTestId('status')).toHaveTextContent('paused');

      // When
      await userEvent.press(screen.getByRole('button', { name: 'resume' }));

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    });

    const beginThenUnmount = async () => {
      const session = await renderSession();
      const capabilities = Promise.withResolvers<typeof FULL>();
      session.speechRecognizer.getCapabilities.mockReturnValue(capabilities.promise);
      await userEvent.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await act(async () => session.unmount());
      return { ...session, capabilities };
    };

    it('인식기를 시작하지 않아 마이크가 켜진 채 남지 않는다', async () => {
      // Given
      const { speechRecognizer, analytics, capabilities } = await beginThenUnmount();

      // When
      await act(async () => capabilities.resolve(FULL));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(analytics.trackEvent).not.toHaveBeenCalledWith(
        'voice_capture_started',
        expect.anything(),
      );
    });

    it('확인이 늦게 실패해도 오류와 실패 이벤트를 남기지 않는다', async () => {
      // Given
      const { analytics, capabilities } = await beginThenUnmount();
      logger.error.mockClear();

      // When
      await act(async () => capabilities.reject(new Error('native')));

      // Then
      expect(logger.error).not.toHaveBeenCalled();
      expect(analytics.trackEvent).not.toHaveBeenCalledWith(
        'voice_capture_failed',
        expect.anything(),
      );
    });

    it('언어 확인이 늦게 끝나도 다른 세션의 인식기를 멈추지 않는다', async () => {
      // Given
      const user = userEvent.setup();
      const { speechRecognizer, unmount } = await renderSession();
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      const capabilities = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValue(capabilities.promise);
      await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));

      // When
      await act(async () => unmount());
      await act(async () => capabilities.resolve(FULL));

      // Then
      expect(speechRecognizer.stop).not.toHaveBeenCalled();
    });
  });

  describe('분석과 진단 값', () => {
    const beginListening = async (options?: { mode?: 'quick' | 'note' }) => {
      const session = await renderSession(options);
      logger.error.mockClear();
      logger.info.mockClear();
      await userEvent.press(screen.getByRole('button', { name: 'begin' }));
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      return session;
    };

    const say = (speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>) =>
      act(async () =>
        speechRecognizer.emit({ type: 'result', transcript: '한 말', isFinal: true, segments: [] }),
      );

    it.each(['not-allowed', 'audio-capture'] as const)(
      '%s로 실패하면 실패 이벤트를 남기고 글자를 든 채 멈춘다',
      async (code) => {
        // Given
        const { speechRecognizer, analytics } = await beginListening();
        await say(speechRecognizer);

        // When
        await act(async () => speechRecognizer.emit({ type: 'error', code }));

        // Then
        expect(screen.getByTestId('status')).toHaveTextContent('failed');
        expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_failed', {
          mode: 'quick',
          reason: code,
        });
      },
    );

    it('앱이 고칠 수 없는 오류만 Sentry 오류로 남기고 나머지는 정보로 남긴다', async () => {
      // Given
      const { speechRecognizer } = await beginListening();

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'no-speech' }));

      // Then
      expect(logger.error).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(VOICE_LOG_EVENT.RECOGNIZER_EXPECTED_STOP, {
        speech_error: 'no-speech',
        on_device: true,
      });

      // When
      await act(async () => speechRecognizer.emit({ type: 'error', code: 'audio-capture' }));

      // Then
      expect(logger.error).toHaveBeenCalledWith(
        VOICE_LOG_EVENT.RECOGNIZER_FAILED,
        expect.any(Error),
        { speech_error: 'audio-capture', on_device: true },
      );
    });

    it('기능 확인이 실패하면 오류를 남기고 실패로 멈춘다', async () => {
      // Given
      const user = userEvent.setup();
      const speechRecognizer = createSpeechRecognizerStub();
      speechRecognizer.getCapabilities.mockRejectedValue(new Error('native'));
      logger.error.mockClear();
      await renderScreen(<SessionProbe onCaptured={jest.fn()} />, {
        di: createTestDi({
          ports: {
            speechRecognizer,
            analytics: createAnalyticsStub(),
            logger,
            errorReporter: createErrorReporterStub(),
          },
        }),
      });

      // When
      await user.press(screen.getByRole('button', { name: 'begin' }));

      // Then
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('failed'));
      expect(speechRecognizer.start).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        VOICE_LOG_EVENT.RECOGNIZER_FAILED,
        expect.any(Error),
        { speech_error: 'unknown' },
      );
    });

    it('인식을 쓸 수 없어 실패한 뒤 다시 시도하면 준비 화면에 갇히지 않고 인식기를 다시 시작한다', async () => {
      // Given
      const user = userEvent.setup();
      const speechRecognizer = createSpeechRecognizerStub();
      speechRecognizer.getCapabilities.mockResolvedValue({
        isAvailable: false,
        canRecognizeOnDevice: false,
        canDownloadOnDeviceModel: false,
        canSaveRecording: false,
        canContinue: false,
      });
      await renderScreen(<SessionProbe onCaptured={jest.fn()} />, {
        di: createTestDi({
          ports: {
            speechRecognizer,
            analytics: createAnalyticsStub(),
            logger,
            errorReporter: createErrorReporterStub(),
          },
        }),
      });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('failed'));

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));

      // Then
      await waitFor(() => expect(speechRecognizer.start).toHaveBeenCalledTimes(1));
    });
  });

  describe('듣기를 떠나는 길마다 마이크를 놓는다', () => {
    setupFakeTimersPerTest();

    /** 녹음이 답을 기다리는 가장 긴 시간(3초)보다 길다 */
    const LONGEST_WAIT_MS = 3_100;
    const LIMIT_SECONDS = 20;

    type Session = Awaited<ReturnType<typeof renderSession>>;
    const press = (name: string) =>
      userEvent
        .setup({ advanceTimers: jest.advanceTimersByTime })
        .press(screen.getByRole('button', { name }));

    const beginListening = async (mode: 'quick' | 'note') => {
      const session = await renderSession({
        mode,
        maxSeconds: LIMIT_SECONDS,
        onLimitReached: jest.fn(),
      });
      await press('begin');
      await act(async () => jest.advanceTimersByTimeAsync(0));
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      return session;
    };

    /** `isImmediate`는 답을 기다릴 수 없어 그 자리에서 놓아야 하는 길이다 */
    const LEAVES: {
      way: string;
      leave: (session: Session) => Promise<void>;
      isImmediate?: boolean;
    }[] = [
      { way: '다 말했어요를 누른다', leave: () => press('finish') },
      { way: '일시정지한다', leave: () => press('pause') },
      { way: '그만둔다', leave: () => press('cancel') },
      { way: '탭을 바꾸거나 다른 화면이 올라온다', leave: () => press('interrupt') },
      {
        way: '뒤로 가 화면이 내려간다',
        leave: async ({ unmount }) => {
          await act(async () => unmount());
        },
        isImmediate: true,
      },
      {
        way: '홈으로 가거나 화면을 잠근다',
        leave: ({ appLifecycle }) => act(async () => appLifecycle.emit('background')),
        isImmediate: true,
      },
      {
        way: '로그아웃한다',
        leave: ({ di }) => act(async () => di.signOutEpoch.advance()),
        isImmediate: true,
      },
      {
        way: '전화가 온다',
        leave: ({ speechRecognizer }) =>
          act(async () => speechRecognizer.emit({ type: 'error', code: 'interrupted' })),
      },
      {
        way: '이어폰이 빠지거나 다른 앱이 마이크를 가져간다',
        leave: ({ speechRecognizer }) =>
          act(async () => speechRecognizer.emit({ type: 'error', code: 'audio-capture' })),
      },
      {
        way: '설정에서 권한을 거둔다',
        leave: ({ speechRecognizer }) =>
          act(async () => speechRecognizer.emit({ type: 'error', code: 'not-allowed' })),
      },
      {
        way: '시간 한도가 된다',
        leave: () => act(() => jest.advanceTimersByTimeAsync(LIMIT_SECONDS * 1_000)),
      },
    ];

    it.each(
      LEAVES.flatMap(({ way, leave }) => [
        { way, leave, mode: 'quick' as const },
        { way, leave, mode: 'note' as const },
      ]),
    )(
      '$mode: $way. 인식기가 끝내 답하지 않아도 abort가 꼭 한 번 가고 타이머와 구독이 남지 않는다',
      async ({ mode, leave }) => {
        // Given
        const session = await beginListening(mode);
        const { speechRecognizer, appLifecycle, unmount } = session;

        // When
        await leave(session);
        await act(async () => jest.advanceTimersByTimeAsync(LONGEST_WAIT_MS));

        // Then
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
        expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);

        // When
        await act(async () => unmount());

        // Then
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
        expect(speechRecognizer.getListenerCount()).toBe(0);
        expect(appLifecycle.getListenerCount()).toBe(0);
      },
    );

    it.each(LEAVES.filter(({ isImmediate }) => isImmediate === true))(
      '$way. 답을 기다리지 않고 그 자리에서 놓는다',
      async ({ leave }) => {
        // Given
        const session = await beginListening('note');

        // When
        await leave(session);

        // Then
        expect(session.speechRecognizer.abort).toHaveBeenCalledTimes(1);
      },
    );

    it('여는 사이에 다른 화면이 올라오면 늦은 시작 신호가 와도 듣지 않는다', async () => {
      // Given
      const { speechRecognizer } = await renderSession();
      await press('begin');
      await act(async () => jest.advanceTimersByTimeAsync(0));

      // When
      await press('interrupt');
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () => jest.advanceTimersByTimeAsync(LONGEST_WAIT_MS));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('paused');
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('멈추고 0.5초 뒤 이어 들으면 앞 인식기가 답하지 않아도 놓은 다음에 한 번만 연다', async () => {
      // Given
      const { speechRecognizer } = await beginListening('note');
      const commands: string[] = [];
      speechRecognizer.abort.mockImplementation(() => commands.push('abort'));
      speechRecognizer.start.mockImplementation(() => commands.push('start'));
      await press('pause');
      await act(async () => jest.advanceTimersByTimeAsync(500));

      // When
      await press('resume');
      await act(async () => jest.advanceTimersByTimeAsync(LONGEST_WAIT_MS));
      // 놓은 앞 구간의 end는 새 구간의 시작 신호보다 먼저 온다
      await act(async () => speechRecognizer.emit({ type: 'end' }));
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(commands).toEqual(['abort', 'start']);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
    });
  });

  describe('타이머와 인식기 정리', () => {
    const QUIET = 0;

    setupFakeTimersPerTest();

    const flushPromises = () => act(async () => jest.advanceTimersByTimeAsync(0));

    const beginListening = async (options?: Parameters<typeof renderSession>[0]) => {
      const session = await renderSession(options);
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      await act(async () => session.speechRecognizer.emit({ type: 'start' }));
      return { ...session, user };
    };

    const say = (speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>) =>
      act(async () =>
        speechRecognizer.emit({ type: 'result', transcript: '한 말', isFinal: true, segments: [] }),
      );

    describe('끝내기', () => {
      it('끝내기를 눌렀는데 인식기가 end를 주지 않아도 잠시 뒤 모은 글자를 한 번만 넘긴다', async () => {
        // Given
        const { speechRecognizer, analytics, onCaptured, user } = await beginListening();
        await say(speechRecognizer);
        await user.press(screen.getByRole('button', { name: 'finish' }));

        // When
        await act(async () => jest.advanceTimersByTimeAsync(1_400));

        // Then
        expect(onCaptured).not.toHaveBeenCalled();

        // When
        await act(async () => jest.advanceTimersByTimeAsync(200));

        // Then
        expect(onCaptured).toHaveBeenCalledTimes(1);
        expect(onCaptured).toHaveBeenCalledWith('한 말');

        // When
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // Then
        expect(onCaptured).toHaveBeenCalledTimes(1);
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(1);
      });

      it('침묵으로 곧 끝내려던 참에 일시정지하면 알아서 끝내지 않는다', async () => {
        // Given
        const { speechRecognizer, onCaptured, user } = await beginListening();
        await say(speechRecognizer);
        await act(async () => speechRecognizer.emit({ type: 'volume', level: QUIET }));
        await act(async () => jest.advanceTimersByTimeAsync(1_000));

        // When
        await user.press(screen.getByRole('button', { name: 'pause' }));
        await act(async () => jest.advanceTimersByTimeAsync(5_000));

        // Then
        expect(screen.getByTestId('status')).toHaveTextContent('paused');
        expect(onCaptured).not.toHaveBeenCalled();
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
      });
    });

    describe('취소', () => {
      it('듣는 중에 취소하면 인식기를 끊고 처음으로 돌아가며 결과를 취소로 한 번 남긴다', async () => {
        // Given
        const { speechRecognizer, analytics, onCaptured, user } = await beginListening();
        await say(speechRecognizer);

        // When
        await user.press(screen.getByRole('button', { name: 'cancel' }));

        // Then
        expect(screen.getByTestId('status')).toHaveTextContent('idle');
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
        expect(onCaptured).not.toHaveBeenCalled();
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(1);
        expect(analytics.trackEvent).toHaveBeenCalledWith('voice_capture_finished', {
          mode: 'quick',
          outcome: 'cancelled',
          duration_bucket: 'lt_30s',
          pause_count: 0,
        });
      });

      it('들은 글자 없이 취소하면 결과를 빈 세션으로 남긴다', async () => {
        // Given
        const { analytics, user } = await beginListening();

        // When
        await user.press(screen.getByRole('button', { name: 'cancel' }));

        // Then
        expect(analytics.trackEvent).toHaveBeenCalledWith(
          'voice_capture_finished',
          expect.objectContaining({ outcome: 'empty' }),
        );
      });

      it('듣기 전에 취소하면 인식기를 끊지 않고 결과도 남기지 않는다', async () => {
        // Given
        const { speechRecognizer, analytics } = await renderSession();
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        // When
        await user.press(screen.getByRole('button', { name: 'cancel' }));

        // Then
        expect(speechRecognizer.abort).not.toHaveBeenCalled();
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(0);
      });

      it('끝내는 중에 취소하면 남은 끝내기 타이머가 글자를 넘기거나 결과를 또 남기지 않는다', async () => {
        // Given
        const { speechRecognizer, analytics, onCaptured, user } = await beginListening();
        await say(speechRecognizer);
        await user.press(screen.getByRole('button', { name: 'finish' }));

        // When
        await user.press(screen.getByRole('button', { name: 'cancel' }));
        await act(async () => jest.advanceTimersByTimeAsync(2_000));

        // Then
        expect(onCaptured).not.toHaveBeenCalled();
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(1);
      });

      it('취소한 뒤 다시 시작하면 앞 구간의 end를 기다리지 않고 인식기를 바로 연다', async () => {
        // Given
        const { speechRecognizer, user } = await beginListening();
        await user.press(screen.getByRole('button', { name: 'cancel' }));

        // When
        await user.press(screen.getByRole('button', { name: 'begin' }));
        await flushPromises();

        // Then
        expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      });
    });

    it('시작을 두 번 눌러도 인식기를 한 번만 열고 시작 이벤트도 한 번만 남긴다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

      // When
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await act(async () => jest.advanceTimersByTimeAsync(2_000));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'voice_capture_started')).toHaveLength(1);
    });

    describe('화면이 내려갈 때', () => {
      it('끝내는 중에 내려가면 인식기를 끊고 남은 끝내기 타이머가 글자를 넘기거나 결과를 남기지 않는다', async () => {
        // Given
        const { speechRecognizer, analytics, onCaptured, unmount, user } = await beginListening();
        await say(speechRecognizer);
        await user.press(screen.getByRole('button', { name: 'finish' }));

        // When
        await act(async () => unmount());
        await act(async () => jest.advanceTimersByTimeAsync(2_000));

        // Then
        expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
        expect(onCaptured).not.toHaveBeenCalled();
        expect(getTrackedEvents(analytics, 'voice_capture_finished')).toHaveLength(0);
      });

      it('이어 듣기를 기다리는 중에 내려가면 인식기를 다시 열지 않는다', async () => {
        // Given
        const { speechRecognizer, unmount, user } = await beginListening();
        await user.press(screen.getByRole('button', { name: 'pause' }));
        await user.press(screen.getByRole('button', { name: 'resume' }));

        // When
        await act(async () => unmount());
        await act(async () => jest.advanceTimersByTimeAsync(2_000));

        // Then
        expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      });

      it('듣기 전에 내려가면 다른 세션이 쓰는 인식기를 끊지 않는다', async () => {
        // Given
        const { speechRecognizer, unmount } = await renderSession();

        // When
        await act(async () => unmount());

        // Then
        expect(speechRecognizer.abort).not.toHaveBeenCalled();
      });

      it('정리를 기다리는 중에 내려가면 인식기를 끊지 않는다', async () => {
        // Given
        const { speechRecognizer, onCaptured, unmount, user } = await beginListening();
        const handover = Promise.withResolvers<void>();
        onCaptured.mockReturnValue(handover.promise);
        await say(speechRecognizer);
        await user.press(screen.getByRole('button', { name: 'finish' }));
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // When
        await act(async () => unmount());
        await act(async () => handover.resolve());

        // Then
        expect(onCaptured).toHaveBeenCalledTimes(1);
        expect(speechRecognizer.abort).not.toHaveBeenCalled();
      });
    });

    describe('언어 바꾸기', () => {
      it('언어 확인이 실패하면 인식기를 건드리지 않고 듣던 언어로 이어 듣는다', async () => {
        // Given
        const { speechRecognizer, analytics, user } = await beginListening({ mode: 'note' });
        speechRecognizer.getCapabilities.mockRejectedValueOnce(new Error('native'));

        // When
        await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));
        await flushPromises();

        // Then
        expect(speechRecognizer.stop).not.toHaveBeenCalled();
        expect(screen.getByTestId('status')).toHaveTextContent('listening');
        expect(getTrackedEvents(analytics, 'voice_capture_locale_changed')).toHaveLength(0);

        // When
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // Then
        expect(speechRecognizer.start).toHaveBeenLastCalledWith(
          expect.objectContaining({ locale: 'ko-KR' }),
        );
      });

      it('멈춘 동안 언어를 바꾸면 인식기를 건드리지 않고 이어 들을 때 새 언어로 연다', async () => {
        // Given
        const { speechRecognizer, analytics, user } = await beginListening();
        await user.press(screen.getByRole('button', { name: 'pause' }));
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // When
        await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));
        await flushPromises();

        // Then
        expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
        expect(getTrackedEvents(analytics, 'voice_capture_locale_changed')).toHaveLength(1);

        // When
        await user.press(screen.getByRole('button', { name: 'resume' }));

        // Then
        expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
        expect(speechRecognizer.start).toHaveBeenLastCalledWith(
          expect.objectContaining({ locale: 'en-US' }),
        );
      });
    });
  });

  it('StrictMode·Fast Refresh처럼 상태는 남고 effect만 다시 돌아도 인식기를 한 번만 듣고 시작·일시정지·이어 듣기·내려가기가 그대로다', async () => {
    // Given
    const user = userEvent.setup();
    const speechRecognizer = createSpeechRecognizerStub();
    const probe = <SessionProbe onCaptured={jest.fn()} />;
    // 이 테스트 렌더러는 StrictMode의 effect 재실행을 하지 않아, 같은 일을 하는 Activity로 effect를 정리했다 다시 건다
    const { rerender, unmount } = await renderScreen(<Activity mode="visible">{probe}</Activity>, {
      di: createTestDi({
        ports: {
          speechRecognizer,
          analytics: createAnalyticsStub(),
          logger,
          errorReporter: createErrorReporterStub(),
        },
      }),
    });
    await rerender(<Activity mode="hidden">{probe}</Activity>);
    await rerender(<Activity mode="visible">{probe}</Activity>);

    // When
    await user.press(screen.getByRole('button', { name: 'begin' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(1);
    expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('status')).toHaveTextContent('listening');

    // When
    await user.press(screen.getByRole('button', { name: 'pause' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));
    await user.press(screen.getByRole('button', { name: 'resume' }));
    await act(async () => speechRecognizer.emit({ type: 'start' }));

    // Then
    expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
    expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('status')).toHaveTextContent('listening');

    // When
    await act(async () => unmount());

    // Then
    expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('기능을 확인하는 사이 듣기에 맞지 않는 자리가 되면 마이크를 열지 않고 처음으로 돌아간다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer } = await renderSession({ canOpen: () => false });

    // When
    await user.press(screen.getByRole('button', { name: 'begin' }));

    // Then
    expect(speechRecognizer.start).not.toHaveBeenCalled();
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
  });

  describe('기능 확인이 늦거나 실패할 때', () => {
    const FULL = createSpeechCapabilities();

    setupFakeTimersPerTest();

    const flushPromises = () => act(async () => jest.advanceTimersByTimeAsync(0));

    it('같은 언어로 바꾸기를 확인이 끝나기 전에 두 번 눌러도 구간을 한 번만 닫고 바뀐 언어도 한 번만 남긴다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      const capabilities = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValue(capabilities.promise);

      // When
      await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));
      await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));
      await act(async () => capabilities.resolve(FULL));
      await flushPromises();

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'voice_capture_locale_changed')).toHaveLength(1);

      // When
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ locale: 'en-US' }),
      );
    });

    it('기능 확인이 실패해 멈춘 뒤 이어 듣기를 누르면 다시 확인하고 인식기를 연다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      speechRecognizer.getCapabilities.mockRejectedValueOnce(new Error('native'));
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      expect(screen.getByTestId('status')).toHaveTextContent('failed');

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await flushPromises();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: 'note', locale: 'ko-KR', isOnDevice: true }),
      );

      // When
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
      expect(getTrackedEvents(analytics, 'voice_capture_started')).toHaveLength(1);
    });

    it('다시 시작한 듣기의 기능 확인이 실패하면 앞 듣기의 옵션으로 이어 듣지 않고 다시 확인한다', async () => {
      // Given
      const { speechRecognizer } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      speechRecognizer.getCapabilities.mockRejectedValueOnce(new Error('native'));
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await flushPromises();
      expect(screen.getByTestId('status')).toHaveTextContent('failed');

      // When
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await flushPromises();

      // Then
      expect(speechRecognizer.getCapabilities).toHaveBeenCalledTimes(3);
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ hintWords: expect.not.arrayContaining(['기획팀']) }),
      );
    });

    it.each(['새로 시작', '앱 전환 뒤 수동 재개', '다른 화면에서 돌아와 수동 재개'])(
      '%s 뒤 도착한 앞 구간의 언어 확인으로 새 구간을 멈추지 않는다',
      async (action) => {
        // Given
        const { speechRecognizer, appLifecycle } = await renderSession({ mode: 'note' });
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const press = (name: string) => user.press(screen.getByRole('button', { name }));
        await press('begin');
        await flushPromises();
        await act(async () => speechRecognizer.emit({ type: 'start' }));
        const localeCheck = Promise.withResolvers<typeof FULL>();
        speechRecognizer.getCapabilities.mockReturnValueOnce(localeCheck.promise);
        await press('change-locale-without-waiting');
        if (action === '새로 시작') {
          await press('cancel');
          await press('begin');
        } else if (action === '앱 전환 뒤 수동 재개') {
          await act(async () => appLifecycle.emit('background'));
          await act(async () => appLifecycle.emit('active'));
          await press('resume');
        } else {
          await press('interrupt');
          await act(async () => speechRecognizer.emit({ type: 'end' }));
          await press('resume');
        }
        await flushPromises();
        await act(async () => speechRecognizer.emit({ type: 'start' }));
        speechRecognizer.stop.mockClear();

        // When
        await act(async () => localeCheck.resolve(FULL));
        await flushPromises();

        // Then
        expect(speechRecognizer.stop).not.toHaveBeenCalled();
        expect(screen.getByTestId('status')).toHaveTextContent('listening');

        // When
        await act(async () => speechRecognizer.emit({ type: 'end' }));

        // Then
        expect(speechRecognizer.start).toHaveBeenCalledTimes(3);
        expect(speechRecognizer.start).toHaveBeenLastCalledWith(
          expect.objectContaining({ locale: 'ko-KR' }),
        );
      },
    );

    it('언어 확인을 기다리는 사이 새로 시작한 듣기가 실패해도 앞 듣기의 옵션을 되살리지 않는다', async () => {
      // Given
      const { speechRecognizer } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      const localeCheck = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValueOnce(localeCheck.promise);
      await user.press(screen.getByRole('button', { name: 'change-locale-without-waiting' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      speechRecognizer.getCapabilities.mockRejectedValueOnce(new Error('native'));
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await flushPromises();
      expect(screen.getByTestId('status')).toHaveTextContent('failed');

      // When
      await act(async () => localeCheck.resolve(FULL));
      await flushPromises();
      await user.press(screen.getByRole('button', { name: 'resume' }));
      await flushPromises();

      // Then
      expect(speechRecognizer.getCapabilities).toHaveBeenCalledTimes(4);
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({
          locale: 'ko-KR',
          hintWords: expect.not.arrayContaining(['기획팀']),
        }),
      );
    });

    it('다시 시작한 뒤 앞 요청의 기능 확인이 늦게 끝나도 새 요청의 옵션으로만 연다', async () => {
      // Given
      const { speechRecognizer } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const firstCheck = Promise.withResolvers<typeof FULL>();
      const secondCheck = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities
        .mockReturnValueOnce(firstCheck.promise)
        .mockReturnValueOnce(secondCheck.promise);
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));

      // When
      await act(async () => firstCheck.resolve(FULL));
      await flushPromises();

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();

      // When
      await act(async () => secondCheck.resolve(FULL));
      await flushPromises();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.start).toHaveBeenLastCalledWith(
        expect.objectContaining({ hintWords: expect.not.arrayContaining(['기획팀']) }),
      );
    });

    it('앞 요청의 기능 확인이 늦게 실패해도 새로 시작한 듣기를 실패로 만들지 않는다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const firstCheck = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValueOnce(firstCheck.promise);
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await flushPromises();
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);

      // When
      await act(async () => firstCheck.reject(new Error('native')));
      await flushPromises();

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('preparing');
      expect(getTrackedEvents(analytics, 'voice_capture_failed')).toHaveLength(0);
    });

    it('취소 직후 다시 시작해 기능을 확인하는 사이 앞 구간의 늦은 시작 신호가 와도 옵션 없이 듣는 중이 되지 않는다', async () => {
      // Given
      const { speechRecognizer } = await renderSession({ mode: 'note' });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByRole('button', { name: 'begin' }));
      await flushPromises();
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await user.press(screen.getByRole('button', { name: 'cancel' }));
      const check = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValueOnce(check.promise);
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));

      // When
      await act(async () => speechRecognizer.emit({ type: 'start' }));
      await act(async () => speechRecognizer.emit({ type: 'end' }));

      // Then
      expect(screen.getByTestId('status')).toHaveTextContent('preparing');

      // When
      await act(async () => check.resolve(FULL));
      await flushPromises();
      await act(async () => speechRecognizer.emit({ type: 'start' }));

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('status')).toHaveTextContent('listening');
    });

    it('시작 신호 없이 실패한 뒤 기능 확인이 늦게 실패해도 실패를 한 번만 남긴다', async () => {
      // Given
      const { speechRecognizer, analytics } = await renderSession();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const capabilities = Promise.withResolvers<typeof FULL>();
      speechRecognizer.getCapabilities.mockReturnValue(capabilities.promise);
      await user.press(screen.getByRole('button', { name: 'begin-without-waiting' }));
      await act(async () => jest.advanceTimersByTimeAsync(VOICE_PREPARING_TIMEOUT_MS));
      expect(screen.getByTestId('status')).toHaveTextContent('failed');

      // When
      await act(async () => capabilities.reject(new Error('native')));
      await flushPromises();

      // Then
      expect(getTrackedEvents(analytics, 'voice_capture_failed')).toHaveLength(1);
    });
  });
});
