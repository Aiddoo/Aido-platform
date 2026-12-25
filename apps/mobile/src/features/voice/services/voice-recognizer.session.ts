import type { SpeechRecognizer, SpeechStartOptions } from '@src/core/ports/speech-recognizer';
import { createTimerSlots } from '@src/shared/utils/create-timer-slots';

import { toSpeechStartOptions } from '../apis/speech-hint.mapper';
import { COMMON_SPEECH_HINTS } from '../constants/speech-hints.constants';
import { RECOGNIZER_END_TIMEOUT_MS } from '../constants/voice.constants';
import type { VoiceCaptureState } from '../domains/voice-capture.model';
import {
  type VoiceRecognizerLinkEvent,
  VoiceRecognizerLinkPolicy,
  type VolumeSample,
  createVoiceRecognizerLink,
} from '../domains/voice-recognizer-link.model';

interface VoiceRecognizerSessionPorts {
  speechRecognizer: Pick<SpeechRecognizer, 'start' | 'stop' | 'abort'>;
  /** 인식기의 시작을 아직 기다리는가. 미뤄 둔 시작은 그 사이 그만두지 않았을 때만 연다 */
  isAwaitingStart: () => boolean;
}

interface CloseOptions {
  /** 이 안에 `end`가 오지 않으면 abort로 마이크를 놓는다 */
  releaseAfterMs: number;
  /** `end`가 오지 않아 끝난 것으로 볼 때 부른다. 열린 구간이 없으면 기다리지 않고 바로 부른다 */
  onUnanswered?: () => void;
}

/** stop 뒤 `end`를 기다리는 일. 이름 하나에 타이머 하나라 다시 걸면 앞의 것을 지운다 */
type EndWait = 'finalize' | 'release' | 'deferredStart';

/**
 * 마이크를 한 번 여닫는 일. 인식기 명령과 그리지 않는 연결 상태, `end` 대기 타이머를 React 밖에 둔다.
 * 마이크를 닫는 길은 `close`(답을 기다린다)와 `releaseNow`(바로 놓는다) 둘뿐이다.
 * 놓은 뒤에도 막지 않아 effect가 다시 돌아 붙은 훅이 이어 쓴다
 */
export class VoiceRecognizerSession {
  readonly #ports: VoiceRecognizerSessionPorts;
  readonly #endWaits = createTimerSlots<EndWait>();
  #link = createVoiceRecognizerLink();
  #startOptions: SpeechStartOptions | null = null;

  constructor(ports: VoiceRecognizerSessionPorts) {
    this.#ports = ports;
  }

  getStartOptions = (): SpeechStartOptions | null => this.#startOptions;

  /** 다음 시작과 다시 열기에 쓸 옵션. 새로 듣기 시작하면 기능을 확인할 때까지 null로 비운다 */
  setStartOptions = (options: SpeechStartOptions | null): void => {
    this.#startOptions = options;
  };

  /** 인식기에 맡긴 구간이 아직 끝나지 않았다. 마이크를 쥐고 있을 수 있는 동안이다 */
  isRunning = (): boolean => this.#link.isRunning;

  /** 지금 구간에 앱이 stop을 불렀다. 그 구간의 오류는 실패가 아니라 멈춤 응답일 수 있다 */
  isStopRequested = (): boolean => this.#link.isStopRequested;

  isSpeaking = (sample: VolumeSample): boolean =>
    VoiceRecognizerLinkPolicy.isSpeaking(this.#link, sample);

  shouldAcceptStart = (): boolean => VoiceRecognizerLinkPolicy.shouldAcceptStart(this.#link);

  /** 앞 구간이 끝나지 않았는데 다시 열면 Android가 파일을 마무리하지 않고 버린다. `end`까지 미룬다 */
  startAfterEnd = (): void => {
    if (!this.#link.isRunning) {
      this.startDeferred();
      return;
    }
    this.#endWaits.set('deferredStart', this.startDeferred, RECOGNIZER_END_TIMEOUT_MS);
  };

  hasDeferredStart = (): boolean => this.#endWaits.has('deferredStart');

  /** 미뤄 둔 시작을 연다. 기다리는 사이 준비를 그만뒀으면 열지 않는다 */
  startDeferred = (): void => {
    this.cancelDeferredStart();
    const options = this.#startOptions;
    if (options == null || !this.#ports.isAwaitingStart()) {
      return;
    }
    // 앞 구간이 끝내 답하지 않았으면 먼저 놓는다. 그대로 열면 앞 인식기가 마이크를 쥔 채 둘이 된다
    this.releaseNow();
    this.#update({ type: 'start-requested', at: Date.now() });
    this.#open(options);
  };

  cancelDeferredStart = (): void => {
    this.#endWaits.clear('deferredStart');
  };

  /** 사용자가 끝내지 않았는데 끝난 구간을 같은 옵션으로 다시 연다. 너무 빨리 끝나기를 되풀이하거나 정한 옵션이 없어 열지 못했으면 false다 */
  restartSegment = (): boolean => {
    const options = this.#startOptions;
    const now = Date.now();
    if (options == null || VoiceRecognizerLinkPolicy.isRestartLooping(this.#link, now)) {
      return false;
    }
    this.#update({ type: 'segment-restarted', at: now });
    this.#open(options);
    return true;
  };

  /** 지금 구간을 닫고 마지막 글자와 파일을 기다린다. stop에 답하지 않는 Android 기기가 있어 시간이 지나면 놓는다 */
  close = ({ releaseAfterMs, onUnanswered }: CloseOptions): void => {
    if (!this.#link.isRunning) {
      onUnanswered?.();
      return;
    }
    this.#update({ type: 'stop-requested' });
    this.#ports.speechRecognizer.stop();
    if (onUnanswered != null) {
      this.#endWaits.set('finalize', onUnanswered, RECOGNIZER_END_TIMEOUT_MS);
    }
    this.releaseAfter(releaseAfterMs);
  };

  /** 인식기가 스스로 멈췄다고 알린 뒤에도 `end`가 없으면 놓는다 */
  releaseAfter = (delayMs: number): void => {
    if (this.#link.isRunning) {
      this.#endWaits.set('release', this.releaseNow, delayMs);
    }
  };

  /** 답을 기다리지 않고 마이크를 놓는다. 앱이 뒤로 가면 Android가 JS 타이머를 멈춰 기다릴 수 없다. 쓰던 녹음 파일은 그때까지 쓴 만큼 온다 */
  releaseNow = (): void => {
    this.#endWaits.clear('release');
    if (!this.#link.isRunning) {
      return;
    }
    this.#ports.speechRecognizer.abort();
    this.#update({ type: 'aborted' });
  };

  noteStarted = (at: number): void => {
    this.#update({ type: 'started', at });
  };

  noteTextHeard = (transcript: string, at: number): void => {
    this.#update({ type: 'text-heard', transcript, at });
  };

  /** `end`를 받았다. 새 구간을 연 뒤에 온, 앞에서 끊은 구간의 것이면 false다. 미뤄 둔 시작은 부른 쪽이 연다 */
  noteEnded = (): boolean => {
    if (VoiceRecognizerLinkPolicy.isEndOfAbortedSegment(this.#link)) {
      return false;
    }
    this.#update({ type: 'ended' });
    this.#endWaits.clear('finalize');
    this.#endWaits.clear('release');
    return true;
  };

  sampleVolume = (sample: VolumeSample): void => {
    this.#update({ type: 'volume-sampled', ...sample });
  };

  /** 파형은 움직이는데 글자가 오지 않아 구간을 다시 열 때다 */
  isStalled = (state: Pick<VoiceCaptureState, 'status'>, now: number): boolean =>
    VoiceRecognizerLinkPolicy.shouldRestartStalledRecognizer(this.#link, state, now);

  /** 글자가 멈춘 구간을 닫는다. 곧바로 새로 열면 Android가 파일을 버려 그 `end` 뒤에 부른 쪽이 연다 */
  closeStalledSegment = (now: number): void => {
    this.#update({ type: 'stall-restarted', at: now });
    this.close({ releaseAfterMs: RECOGNIZER_END_TIMEOUT_MS });
  };

  cancelEndWaits = (): void => {
    this.#endWaits.clearAll();
  };

  /** 타이머를 지우고 쥐고 있던 마이크를 놓는다. 명령과 이벤트는 막지 않아 다시 붙은 훅이 이어 쓴다 */
  dispose = (): void => {
    this.cancelEndWaits();
    this.releaseNow();
  };

  #update = (event: VoiceRecognizerLinkEvent): void => {
    this.#link = VoiceRecognizerLinkPolicy.reduceRecognizerLink(this.#link, event);
  };

  #open = (options: SpeechStartOptions): void => {
    this.#ports.speechRecognizer.start(
      toSpeechStartOptions(options, COMMON_SPEECH_HINTS[options.locale]),
    );
  };
}
