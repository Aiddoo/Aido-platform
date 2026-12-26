import type { SpeechStartOptions } from '@src/core/ports/speech-recognizer';
import { createSpeechRecognizerStub } from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createCaptureState } from '../__tests__/voice.fixtures';
import { RECOGNIZER_END_TIMEOUT_MS } from '../constants/voice.constants';
import { VoiceCapturePolicy, type VoiceCaptureState } from '../domains/voice-capture.model';
import { VoiceRecognizerSession } from './voice-recognizer.session';

const START_OPTIONS: SpeechStartOptions = {
  locale: 'ko-KR',
  mode: 'note',
  hintWords: [],
  isOnDevice: true,
  recordingDirectory: null,
};
const PREPARING = createCaptureState({ status: 'preparing' });
const LISTENING = createCaptureState({ status: 'listening', listeningSince: 0 });
const IDLE = createCaptureState({ status: 'idle' });

function createSession(initial: VoiceCaptureState) {
  const speechRecognizer = createSpeechRecognizerStub();
  const capture = { state: initial };
  const session = new VoiceRecognizerSession({
    speechRecognizer,
    isAwaitingStart: () => VoiceCapturePolicy.isAwaitingStart(capture.state),
  });
  session.setStartOptions(START_OPTIONS);
  return { speechRecognizer, capture, session };
}

/** 인식기가 시작을 알려 마이크를 쥐고 있는 세션 */
function createRunningSession() {
  const created = createSession(PREPARING);
  created.session.startAfterEnd();
  created.session.noteStarted(0);
  created.capture.state = LISTENING;
  return created;
}

describe('VoiceRecognizerSession', () => {
  setupFakeTimersPerTest({ now: 0 });

  describe('앞 구간이 끝난 뒤에 열기', () => {
    it('도는 구간이 없으면 바로 연다', () => {
      // Given
      const { speechRecognizer, session } = createSession(PREPARING);

      // When
      session.startAfterEnd();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(session.hasDeferredStart()).toBe(false);
    });

    it('앞 구간이 돌고 있으면 미뤄 두고 end가 오지 않아도 잠시 뒤 놓고 연다', () => {
      // Given
      const { speechRecognizer, session } = createSession(PREPARING);
      session.startAfterEnd();

      // When
      session.startAfterEnd();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
      expect(session.hasDeferredStart()).toBe(true);

      // When
      jest.advanceTimersByTime(RECOGNIZER_END_TIMEOUT_MS);

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
      expect(session.hasDeferredStart()).toBe(false);
    });

    it('기다리는 사이 준비를 그만뒀으면 열지 않는다', () => {
      // Given
      const { speechRecognizer, capture, session } = createSession(PREPARING);
      session.startAfterEnd();
      session.startAfterEnd();
      capture.state = IDLE;

      // When
      jest.advanceTimersByTime(RECOGNIZER_END_TIMEOUT_MS);

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
    });
  });

  describe('끝난 구간 다시 열기', () => {
    it('정한 옵션이 없으면 열지 못했다고 알려 부른 쪽이 듣는 중으로 남기지 않게 한다', () => {
      // Given
      const { speechRecognizer, session } = createSession(LISTENING);
      session.setStartOptions(null);

      // When
      const hasRestarted = session.restartSegment();

      // Then
      expect(hasRestarted).toBe(false);
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });

    it('옵션이 있으면 같은 옵션으로 다시 연다', () => {
      // Given
      const { speechRecognizer, session } = createSession(LISTENING);

      // When
      const hasRestarted = session.restartSegment();

      // Then
      expect(hasRestarted).toBe(true);
      expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
    });
  });

  describe('답을 기다리며 닫기', () => {
    const RELEASE_AFTER_MS = 3_000;

    it('end가 오면 끝난 것으로 보는 알림도 abort도 부르지 않는다', () => {
      // Given
      const { speechRecognizer, session } = createRunningSession();
      const onUnanswered = jest.fn();
      session.close({ releaseAfterMs: RELEASE_AFTER_MS, onUnanswered });

      // When
      session.noteEnded();
      jest.advanceTimersByTime(RELEASE_AFTER_MS);

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.abort).not.toHaveBeenCalled();
      expect(onUnanswered).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('end가 오지 않으면 끝난 것으로 한 번 알리고, 정한 시간이 되면 abort를 꼭 한 번 보낸다', () => {
      // Given
      const { speechRecognizer, session } = createRunningSession();
      const onUnanswered = jest.fn();
      session.close({ releaseAfterMs: RELEASE_AFTER_MS, onUnanswered });

      // When
      jest.advanceTimersByTime(RELEASE_AFTER_MS - 1);

      // Then
      expect(onUnanswered).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.abort).not.toHaveBeenCalled();

      // When
      jest.advanceTimersByTime(RELEASE_AFTER_MS);

      // Then
      expect(onUnanswered).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('열린 구간이 없으면 인식기를 건드리지 않고 바로 끝난 것으로 알린다', () => {
      // Given
      const { speechRecognizer, session } = createSession(PREPARING);
      const onUnanswered = jest.fn();

      // When
      session.close({ releaseAfterMs: RELEASE_AFTER_MS, onUnanswered });

      // Then
      expect(onUnanswered).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.stop).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('닫고 0.5초 뒤 이어 열면 앞 구간이 답하지 않아도 abort 한 번 다음에 시작 한 번이다', () => {
      // Given
      const { speechRecognizer, capture, session } = createRunningSession();
      const commands: string[] = [];
      speechRecognizer.abort.mockImplementation(() => commands.push('abort'));
      speechRecognizer.start.mockImplementation(() => commands.push('start'));
      session.close({ releaseAfterMs: RELEASE_AFTER_MS });
      jest.advanceTimersByTime(500);

      // When
      capture.state = PREPARING;
      session.startAfterEnd();
      jest.advanceTimersByTime(RELEASE_AFTER_MS * 2);

      // Then
      expect(commands).toEqual(['abort', 'start']);
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('기다리지 않고 놓기', () => {
    it('닫는 중이어도 타이머 없이 바로 abort를 한 번만 보낸다', () => {
      // Given
      const { speechRecognizer, session } = createRunningSession();
      session.close({ releaseAfterMs: 3_000 });

      // When
      session.releaseNow();
      session.releaseNow();
      jest.advanceTimersByTime(3_000);

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('놓자마자 새로 열면 앞 구간의 늦은 end가 새 구간을 닫지 않는다', () => {
      // Given
      const { capture, session } = createRunningSession();
      session.releaseNow();
      capture.state = PREPARING;
      session.startAfterEnd();

      // When
      const isMine = session.noteEnded();

      // Then
      expect(isMine).toBe(false);
      expect(session.shouldAcceptStart()).toBe(true);

      // When
      session.noteStarted(0);

      // Then
      expect(session.noteEnded()).toBe(true);
      expect(session.isRunning()).toBe(false);
    });
  });

  describe('멈춘 구간 닫기', () => {
    it.each([
      { why: 'stop의 답이 없으면', hasEnded: false, abortCount: 1 },
      { why: 'end가 먼저 오면', hasEnded: true, abortCount: 0 },
    ])('$why abort를 $abortCount번 보낸다', ({ hasEnded, abortCount }) => {
      // Given
      const { speechRecognizer, session } = createRunningSession();
      session.closeStalledSegment(0);
      if (hasEnded) {
        session.noteEnded();
      }

      // When
      jest.advanceTimersByTime(RECOGNIZER_END_TIMEOUT_MS);

      // Then
      expect(speechRecognizer.stop).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(abortCount);
    });
  });

  describe('화면이 내려갈 때 놓기', () => {
    it('쥐고 있던 마이크를 놓고 남은 타이머를 지운다', () => {
      // Given
      const { speechRecognizer, session } = createRunningSession();
      const onUnanswered = jest.fn();
      session.close({ releaseAfterMs: 3_000, onUnanswered });

      // When
      session.dispose();
      jest.advanceTimersByTime(3_000);

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(onUnanswered).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('연 구간이 없으면 다른 세션이 쓰는 인식기를 끊지 않는다', () => {
      // Given
      const { speechRecognizer, session } = createSession(IDLE);

      // When
      session.dispose();

      // Then
      expect(speechRecognizer.abort).not.toHaveBeenCalled();
    });

    it('놓은 뒤 다시 붙은 훅이 불러도 정해 둔 옵션으로 연다', () => {
      // Given
      const { speechRecognizer, capture, session } = createSession(IDLE);
      session.dispose();
      capture.state = PREPARING;

      // When
      session.startAfterEnd();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledWith(
        expect.objectContaining({ locale: 'ko-KR', mode: 'note' }),
      );
    });
  });
});
