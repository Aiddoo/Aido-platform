import {
  useAppLifecycle,
  useHaptics,
  useSignOutEpoch,
  useSpeechRecognizer,
} from '@src/bootstrap/providers/di-context';
import type { HapticsGateway } from '@src/core/ports/haptics-gateway';
import type {
  SpeechErrorCode,
  SpeechLocale,
  SpeechStartOptions,
} from '@src/core/ports/speech-recognizer';
import type {
  VoiceCaptureEntry,
  VoiceCaptureMode,
} from '@src/shared/analytics/schemas/voice-analytics-payload.schema';
import { useIsUnmountedRef } from '@src/shared/hooks/use-is-unmounted-ref';
import { createTimerSlots } from '@src/shared/utils/create-timer-slots';
import { noop } from 'es-toolkit';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { VOICE_RECORDING_SAVE_WAIT_MS } from '../constants/voice-note.constants';
import {
  AUTO_FINISH_SILENCE_MS,
  UNFINISHED_SENTENCE_SILENCE_MS,
  RECOGNIZER_END_TIMEOUT_MS,
  VOICE_NO_VOLUME_GAP_MS,
  VOICE_PREPARING_TIMEOUT_MS,
} from '../constants/voice.constants';
import { VoiceCaptureProgressPolicy } from '../domains/voice-capture-progress.model';
import {
  VoiceCapturePolicy,
  type VoiceCaptureSeed,
  type VoiceCaptureState,
  type VoicePauseCause,
  type RecognizerUnresponsiveReason,
} from '../domains/voice-capture.model';
import {
  isSpokenText,
  type SpeechResult,
  VoiceTranscriptPolicy,
  type VoiceTranscript,
} from '../domains/voice-transcript.model';
import { VoiceRecognizerSession } from '../services/voice-recognizer.session';
import { createVoiceCaptureStore, type VoiceCaptureStore } from '../stores/voice-capture.store';
import { toAbandonedCaptureOutcome, toCaptureOutcome } from '../utils/voice-analytics';
import { useOnMicrophoneLeave } from './use-on-microphone-leave';
import { useSpeechEvent } from './use-speech-event';
import { useVoiceCaptureState } from './use-voice-capture-state';
import {
  useVoiceCaptureTelemetry,
  type VoiceCaptureTelemetry,
} from './use-voice-capture-telemetry';

/** 닫은 구간의 답을 기다리는 시간. 녹음은 마지막 글자와 파일이 늦게 와 더 기다린 뒤 놓는다 */
const RELEASE_AFTER_MS = {
  quick: RECOGNIZER_END_TIMEOUT_MS,
  note: VOICE_RECORDING_SAVE_WAIT_MS,
} as const satisfies Record<VoiceCaptureMode, number>;

interface UseVoiceCaptureSessionOptions {
  entry: VoiceCaptureEntry;
  /** `quick`은 말이 멈추면 알아서 끝내고, `note`는 사용자가 끝낼 때까지 듣는다 */
  mode?: VoiceCaptureMode;
  /** 한 번에 들을 수 있는 길이(초). null이면 끝이 없다 */
  maxSeconds: number | null;
  /** 길이 한도에 닿았을 때. 없으면 바로 끝낸다 */
  onLimitReached?: () => void;
  /** 말이 들릴 때마다 렌더를 기다리지 않고 부른다. 앱이 꺼져도 남길 곳에 적는다 */
  onHeard?: (transcript: VoiceTranscript) => void;
  /**
   * 다 들은 글자를 넘긴다. 다 가져가면 처음 상태로 돌아가 다시 들을 수 있다. 가져가지 못했으면 던지거나 reject한다.
   * 그러면 글자를 든 채(`captured`) 기다리고 `handOverAgain`이 한 번 더 넘긴다
   */
  onCaptured: (transcript: string) => Promise<void> | void;
}

interface BeginOptions {
  locale: SpeechLocale;
  hintWords: readonly string[];
  /** 녹음 파일을 남길 폴더. 남기지 않는 받아쓰기·빠른 말하기는 null이다 */
  recordingDirectory: string | null;
  seed?: VoiceCaptureSeed;
  /** 인식기를 열기 바로 전에 한 번 더 묻는다. 확인하는 사이 듣기에 맞지 않는 자리가 됐으면 열지 않고 처음으로 돌아간다 */
  canOpen?: () => boolean;
}

/** 듣는 동안 바뀌는 값. 글자와 음량이 올 때마다 부른 화면을 다시 그리지 않게 값이 아니라 읽을 곳을 준다 */
interface VoiceCapture {
  /** 필요한 조각이 `useVoiceCaptureState`로 고른 값만 구독한다 */
  store: Omit<VoiceCaptureStore, 'dispatch'>;
  /** 파형이 UI 스레드에서 읽는 음량 */
  level: SharedValue<number>;
  /** 말이 멈춰 곧 알아서 끝낼 참이다 */
  isQuiet: SharedValue<boolean>;
}

export interface VoiceCaptureControls {
  /** 권한·동의·한도 확인을 마친 뒤 부른다. 시작했으면 true다 */
  begin: (options: BeginOptions) => Promise<boolean>;
  finish: () => void;
  pause: () => void;
  /** 다른 화면이 올라와 듣기를 멈춘다 */
  interrupt: () => void;
  /** 들은 글자를 저장할 자리가 없어 듣기를 멈춘다 */
  pauseForStorage: () => void;
  resume: () => void;
  /** 바꾼 언어를 지원하지 않을 때만, 들은 글자를 둔 채 이전 언어로 다시 준비한다 */
  retryWithLocale: (locale: SpeechLocale) => boolean;
  cancel: () => void;
  /** 들은 글자를 길게 녹음하기로 넘겼다. 취소와 달리 이어 가는 것이라 따로 남긴다 */
  handOff: () => void;
  /** 넘기지 못한 글자를 한 번 더 넘긴다. 넘기는 중이거나 이미 넘겼으면 아무 일도 하지 않는다 */
  handOverAgain: () => void;
  changeLocale: (locale: SpeechLocale) => Promise<void>;
  getElapsedMs: () => number;
}

/** 시트가 세션을 소유해 회전에도 끊기지 않고, 앱이 뒤로 가면 마이크를 놓고 멈춰 이어 들을 수 있게 둔다 */
export function useVoiceCaptureSession({
  entry,
  mode = 'quick',
  maxSeconds,
  onLimitReached,
  onHeard,
  onCaptured,
}: UseVoiceCaptureSessionOptions) {
  const speechRecognizer = useSpeechRecognizer();
  const haptics = useHaptics();
  const telemetry = useVoiceCaptureTelemetry({ entry, mode });
  const [store] = useState(() => createVoiceCaptureStore());
  const status = useVoiceCaptureState(store, (current) => current.status);
  const [recognizer] = useState(
    () =>
      new VoiceRecognizerSession({
        speechRecognizer,
        isAwaitingStart: () => VoiceCapturePolicy.isAwaitingStart(store.getSnapshot()),
      }),
  );
  const level = useSharedValue(0);
  const silence = useSilenceAutoFinish({
    isEnabled: mode === 'quick',
    canFinish: () => VoiceCapturePolicy.canFinish(store.getSnapshot()),
    getSilenceLimitMs: () =>
      VoiceTranscriptPolicy.endsMidSentence(store.getSnapshot().transcript)
        ? UNFINISHED_SENTENCE_SILENCE_MS
        : AUTO_FINISH_SILENCE_MS,
    onVolumeGap: () => level.set(0),
  });
  const parts: VoiceCaptureParts = {
    store,
    recognizer,
    silence,
    level,
    telemetry,
    haptics,
    releaseAfterMs: RELEASE_AFTER_MS[mode],
    onHeard,
  };

  const signOutEpoch = useSignOutEpoch();
  const [startedEpoch] = useState(() => signOutEpoch.current());
  const isUnmountedRef = useIsUnmountedRef();
  const isAbandoned = () => isUnmountedRef.current || signOutEpoch.current() !== startedEpoch;
  const { begin, resume, retryWithLocale, clearRequest } = useStartCapture({
    parts,
    mode,
    isAbandoned,
  });
  const { changeLocale, cancelLocaleChange } = useChangeCaptureLocale({ parts, mode, isAbandoned });
  useRecognizerEvents(parts, isAbandoned);
  useOnMicrophoneLeave((reason) => {
    cancelLocaleChange();
    if (reason === 'signed-out') {
      clearRequest();
    }
    leaveCapture(parts, reason === 'app-background' ? 'app-background' : 'interrupted');
  });
  // 인식기 이벤트 구독을 먼저 푼 뒤에 끊어야 abort가 보낸 `end`가 내려가는 화면의 상태를 바꾸지 않는다
  useReleaseOnUnmount(() => {
    cancelLocaleChange();
    releaseCapture(parts);
  });
  useCaptureLimit({ parts, isListening: status === 'listening', maxSeconds, onLimitReached });
  const handOverAgain = useCapturedHandover({
    isCaptured: status === 'captured',
    store,
    telemetry,
    onCaptured,
  });
  usePreparingTimeout({ parts, isPreparing: status === 'preparing' });

  const reset = (outcome: 'cancelled' | 'upgraded') => {
    cancelLocaleChange();
    clearRequest();
    resetCapture(parts, outcome);
  };

  const capture: VoiceCapture = { store, level, isQuiet: silence.isQuiet };
  const controls: VoiceCaptureControls = {
    begin,
    finish: () => finishCapture(parts),
    pause: () => pauseCapture(parts, 'user'),
    interrupt: () => {
      cancelLocaleChange();
      pauseCapture(parts, 'interrupted');
    },
    pauseForStorage: () => pauseCapture(parts, 'storage-full'),
    resume,
    retryWithLocale,
    cancel: () => reset('cancelled'),
    handOff: () => reset('upgraded'),
    handOverAgain,
    changeLocale,
    getElapsedMs: () => VoiceCaptureProgressPolicy.getElapsedMs(store.getSnapshot(), Date.now()),
  };

  return [capture, controls] as const;
}

/** 한 세션이 가진 부품. 전이 함수와 지역 훅이 같은 묶음을 받아 인자를 하나씩 내리지 않는다 */
interface VoiceCaptureParts {
  store: VoiceCaptureStore;
  recognizer: VoiceRecognizerSession;
  silence: SilenceAutoFinish;
  /** 파형이 UI 스레드에서 읽는 음량 */
  level: SharedValue<number>;
  telemetry: VoiceCaptureTelemetry;
  haptics: HapticsGateway;
  /** 닫은 구간의 `end`를 이만큼 기다린 뒤 마이크를 놓는다 */
  releaseAfterMs: number;
  onHeard: UseVoiceCaptureSessionOptions['onHeard'];
}

function clearCaptureTimers({ silence, recognizer, level }: VoiceCaptureParts) {
  silence.clear();
  recognizer.cancelEndWaits();
  level.set(0);
}

function releaseCapture(parts: VoiceCaptureParts) {
  // Activity가 같은 상태로 다시 붙더라도 앞에서 준비하던 마이크를 스스로 열지 않는다
  parts.store.dispatch({ type: 'pause', cause: 'interrupted', at: Date.now() });
  clearCaptureTimers(parts);
  parts.recognizer.dispose();
}

/** 닫은 구간이 끝났다(`end`가 왔거나 답이 없어 끝난 것으로 본다). 글자가 있으면 넘길 차례가 되고, 없으면 처음으로 간다 */
function finalizeCapture({ store, telemetry }: VoiceCaptureParts) {
  const { next } = store.dispatch({ type: 'end' });
  telemetry.finished(toCaptureOutcome(next), next);
}

function finishCapture(parts: VoiceCaptureParts) {
  const { store, recognizer, silence, telemetry, releaseAfterMs } = parts;
  silence.cancelQuiet();
  recognizer.cancelDeferredStart();
  const { previous, next } = store.dispatch({ type: 'finish', at: Date.now() });
  if (previous === next) {
    return;
  }
  if (next.status === 'finalizing') {
    recognizer.close({ releaseAfterMs, onUnanswered: () => finalizeCapture(parts) });
    return;
  }
  telemetry.finished(toCaptureOutcome(next), next);
}

function pauseCapture(parts: VoiceCaptureParts, cause: VoicePauseCause) {
  const { store, recognizer, telemetry, releaseAfterMs } = parts;
  const { previous, next } = store.dispatch({ type: 'pause', cause, at: Date.now() });
  if (previous === next) {
    return;
  }
  clearCaptureTimers(parts);
  recognizer.close({ releaseAfterMs });
  telemetry.paused(cause);
}

/** 기다리지 않고 마이크를 놓는다. 이미 닫는 중이어도 놓고, 끝내던 말은 지금까지 들은 글자로 마무리한다 */
function leaveCapture(
  parts: VoiceCaptureParts,
  cause: Extract<VoicePauseCause, 'app-background' | 'interrupted'>,
) {
  const { store, recognizer, telemetry } = parts;
  const { previous, next } = store.dispatch({ type: 'pause', cause, at: Date.now() });
  clearCaptureTimers(parts);
  recognizer.releaseNow();
  if (previous !== next) {
    telemetry.paused(cause);
  }
  if (next.status === 'finalizing') {
    finalizeCapture(parts);
  }
}

function resetCapture(parts: VoiceCaptureParts, outcome: 'cancelled' | 'upgraded') {
  const { store, recognizer, telemetry } = parts;
  const previous = store.getSnapshot();
  clearCaptureTimers(parts);
  store.dispatch({ type: 'cancel' });
  recognizer.releaseNow();
  if (VoiceCapturePolicy.shouldReportCancel(previous)) {
    telemetry.finished(toAbandonedCaptureOutcome(previous, outcome), previous);
  }
}

function settleFailure(
  parts: VoiceCaptureParts,
  failed: Extract<VoiceCaptureState, { status: 'failed' }>,
) {
  clearCaptureTimers(parts);
  parts.recognizer.releaseAfter(parts.releaseAfterMs);
  parts.haptics.notify('error');
  parts.telemetry.failed(failed.reason);
}

function applyRecognizerError(parts: VoiceCaptureParts, code: SpeechErrorCode) {
  const { store, recognizer, telemetry } = parts;
  const isStopRequested = recognizer.isStopRequested();
  const { previous, next } = store.dispatch({
    type: 'error',
    code,
    at: Date.now(),
    isStopRequested,
  });
  const isOnDevice = recognizer.getStartOptions()?.isOnDevice;

  if (VoiceCapturePolicy.isRecognizerFailure(previous, { code, isStopRequested })) {
    telemetry.recognizerFailed(code, isOnDevice);
  } else {
    telemetry.recognizerStopped(code, isOnDevice);
  }

  // 상태를 바꾸지 않은 오류(멈춤 응답, 이미 실패한 세션에 늦게 온 오류)는 진단만 남기고 실패를 또 알리지 않는다
  if (previous === next) {
    return;
  }
  if (next.status === 'failed') {
    settleFailure(parts, next);
    return;
  }
  if (next.status === 'paused') {
    clearCaptureTimers(parts);
    recognizer.releaseAfter(parts.releaseAfterMs);
    telemetry.paused('interrupted');
  }
}

function applyRecognizerUnresponsive(
  parts: VoiceCaptureParts,
  reason: RecognizerUnresponsiveReason,
) {
  const { store, recognizer, telemetry } = parts;
  const { next } = store.dispatch({ type: 'unresponsive', reason, at: Date.now() });
  telemetry.recognizerUnresponsive(reason, recognizer.getStartOptions()?.isOnDevice);
  if (next.status === 'failed') {
    settleFailure(parts, next);
  }
}

/** 인식기 이벤트가 상태·연결·침묵 감시에 닿는 순서를 정한다. 듣지 않을 때 온 이벤트는 `end`만 연결에 남긴다 */
function useRecognizerEvents(parts: VoiceCaptureParts, isAbandoned: () => boolean) {
  const appLifecycle = useAppLifecycle();
  const { store, recognizer, silence, level, telemetry } = parts;

  const handleStart = () => {
    // 취소 직후 다시 시작해 기능을 확인하는 사이 끊은 앞 구간의 시작 신호가 늦게 오면, 옵션도 없이 듣는 중이 된다
    if (!recognizer.shouldAcceptStart()) {
      return;
    }
    const now = Date.now();
    store.dispatch({ type: 'start', at: now });
    recognizer.noteStarted(now);
    // 권한을 묻는 사이 이미 뒤로 갔으면 여는 동안 알림이 없다. 뒤늦은 시작 신호로 몰래 듣지 않는다
    if (appLifecycle.getCurrentState() === 'background') {
      leaveCapture(parts, 'app-background');
    }
  };

  const handleResult = ({ transcript, isFinal }: SpeechResult) => {
    const { next } = store.dispatch({ type: 'result', result: { transcript, isFinal } });
    if (isSpokenText(transcript)) {
      recognizer.noteTextHeard(transcript, Date.now());
      silence.cancelQuiet();
      parts.onHeard?.(next.transcript);
    }
  };

  const finishIfStillSilent: SilenceListener = (elapsed) => {
    if (VoiceCapturePolicy.shouldAutoFinish(store.getSnapshot(), elapsed)) {
      finishCapture(parts);
    }
  };

  const handleVolume = (nextLevel: number) => {
    const now = Date.now();
    level.set(nextLevel);
    const sample = { level: nextLevel, at: now };
    silence.noteVolume(recognizer.isSpeaking(sample), finishIfStillSilent);
    recognizer.sampleVolume(sample);
    if (recognizer.isStalled(store.getSnapshot(), now)) {
      telemetry.stalled(recognizer.getStartOptions()?.isOnDevice ?? false);
      recognizer.closeStalledSegment(now);
    }
  };

  const handleEnd = () => {
    const action = VoiceCapturePolicy.findSegmentEndAction(
      store.getSnapshot(),
      recognizer.hasDeferredStart(),
    );
    match(action)
      .with('start-deferred', () => recognizer.startDeferred())
      .with('restart-segment', () => {
        store.dispatch({ type: 'end' });
        // 다시 열지 못하면(연달아 끝나거나 정한 옵션이 없으면) 인식기 없이 듣는 중으로 남기지 않고 글자를 든 실패로 멈춘다
        if (!recognizer.restartSegment()) {
          applyRecognizerUnresponsive(parts, 'restart-loop');
        }
      })
      .with('finalize', () => finalizeCapture(parts))
      .with(null, noop)
      .exhaustive();
  };

  useSpeechEvent((event) => {
    if (isAbandoned()) {
      return;
    }
    if (event.type === 'end' && !recognizer.noteEnded()) {
      return;
    }
    if (!VoiceCapturePolicy.isActive(store.getSnapshot())) {
      return;
    }
    match(event)
      .with({ type: 'start' }, handleStart)
      .with({ type: 'result' }, handleResult)
      .with({ type: 'volume' }, ({ level: nextLevel }) => handleVolume(nextLevel))
      .with({ type: 'error' }, ({ code }) => applyRecognizerError(parts, code))
      .with({ type: 'end' }, handleEnd)
      .with({ type: 'no-match' }, { type: 'recording-started' }, { type: 'recording-saved' }, noop)
      .exhaustive();
  });
}

interface UseSilenceAutoFinishOptions {
  isEnabled: boolean;
  canFinish: () => boolean;
  /** 말이 멈춘 순간에 한 번 읽는다. 이만큼 조용하면 다 말한 것으로 본다 */
  getSilenceLimitMs: () => number;
  /** 음량 이벤트가 끊겼다. `isEnabled`와 상관없이 부른다 */
  onVolumeGap: () => void;
}

/** 말이 멈춘 채 한도만큼 지났다. 실제로 멈춘 시간을 함께 넘긴다 */
type SilenceListener = (elapsed: { silentMs: number; silenceLimitMs: number }) => void;

interface SilenceAutoFinish {
  /** 말이 멈춰 곧 알아서 끝낼 참이다 */
  isQuiet: SharedValue<boolean>;
  noteVolume: (isSpeaking: boolean, onSilence: SilenceListener) => void;
  cancelQuiet: () => void;
  clear: () => void;
}

/** 말이 멈춘 것을 음량과 글자로 판단해 잠시 뒤 알린다. 알릴 곳은 음량을 넘길 때마다 받는다 */
function useSilenceAutoFinish({
  isEnabled,
  canFinish,
  getSilenceLimitMs,
  onVolumeGap,
}: UseSilenceAutoFinishOptions): SilenceAutoFinish {
  const isQuiet = useSharedValue(false);
  const isQuietRef = useRef(false);
  const [timers] = useState(() => createTimerSlots<'quiet' | 'volumeGap'>());

  const cancelQuiet = () => {
    timers.clear('quiet');
    if (isQuietRef.current) {
      isQuietRef.current = false;
      isQuiet.set(false);
    }
  };

  const markSilence = (onSilence: SilenceListener) => {
    if (!isEnabled || isQuietRef.current || !canFinish()) {
      return;
    }
    isQuietRef.current = true;
    isQuiet.set(true);
    const quietSince = Date.now();
    const silenceLimitMs = getSilenceLimitMs();
    timers.set(
      'quiet',
      () => onSilence({ silentMs: Date.now() - quietSince, silenceLimitMs }),
      silenceLimitMs,
    );
  };

  const noteVolume = (isSpeaking: boolean, onSilence: SilenceListener) => {
    timers.set(
      'volumeGap',
      () => {
        onVolumeGap();
        markSilence(onSilence);
      },
      VOICE_NO_VOLUME_GAP_MS,
    );
    if (isSpeaking) {
      cancelQuiet();
    } else {
      markSilence(onSilence);
    }
  };

  return {
    isQuiet,
    noteVolume,
    cancelQuiet,
    clear: () => {
      cancelQuiet();
      timers.clear('volumeGap');
    },
  };
}

function useReleaseOnUnmount(release: () => void) {
  const releaseOnUnmount = useEffectEvent(release);

  useEffect(() => () => releaseOnUnmount(), []);
}

interface UseCaptureLimitOptions {
  parts: VoiceCaptureParts;
  isListening: boolean;
  maxSeconds: number | null;
  onLimitReached: UseVoiceCaptureSessionOptions['onLimitReached'];
}

function useCaptureLimit({
  parts,
  isListening,
  maxSeconds,
  onLimitReached,
}: UseCaptureLimitOptions) {
  useTimeoutWhile({
    isActive: isListening,
    getDelayMs: () =>
      maxSeconds == null
        ? null
        : VoiceCapturePolicy.getRemainingCaptureMs(parts.store.getSnapshot(), {
            maxSeconds,
            now: Date.now(),
          }),
    onTimeout: () => {
      if (onLimitReached == null) {
        finishCapture(parts);
        return;
      }
      pauseCapture(parts, 'limit');
      onLimitReached();
    },
    restartKey: maxSeconds,
  });
}

interface UsePreparingTimeoutOptions {
  parts: VoiceCaptureParts;
  isPreparing: boolean;
}

/** 시작 신호가 오지 않으면 듣는 중처럼 멈춰 있지 않고 글자를 든 실패 상태로 간다 */
function usePreparingTimeout({ parts, isPreparing }: UsePreparingTimeoutOptions) {
  useTimeoutWhile({
    isActive: isPreparing,
    getDelayMs: () => VOICE_PREPARING_TIMEOUT_MS,
    restartKey: null,
    onTimeout: () => {
      parts.recognizer.releaseNow();
      applyRecognizerUnresponsive(parts, 'preparing-timeout');
    },
  });
}

interface UseCapturedHandoverOptions {
  isCaptured: boolean;
  store: VoiceCaptureStore;
  telemetry: Pick<VoiceCaptureTelemetry, 'handoverFailed'>;
  onCaptured: UseVoiceCaptureSessionOptions['onCaptured'];
}

/**
 * 다 들은 글자를 넘기고, 넘기지 못하면 글자를 든 채 다시 부르기를 기다린다. 넘기는 사이 그만뒀으면 늦게 끝난 넘기기가
 * 새 듣기를 처음으로 되돌리지 않는다
 */
function useCapturedHandover({
  isCaptured,
  store,
  telemetry,
  onCaptured,
}: UseCapturedHandoverOptions): () => void {
  const { getSnapshot, dispatch } = store;
  const [attempt, setAttempt] = useState(0);
  const isWaitingForRetryRef = useRef(false);
  const handOver = useEffectEvent(async (transcript: string) => onCaptured(transcript));
  const waitForRetry = useEffectEvent((error: unknown) => {
    isWaitingForRetryRef.current = true;
    telemetry.handoverFailed(error);
  });

  useEffect(() => {
    isWaitingForRetryRef.current = false;
    if (!isCaptured) {
      return;
    }
    const handover = new AbortController();
    handOver(VoiceTranscriptPolicy.getTranscriptText(getSnapshot().transcript)).then(
      () => {
        if (!handover.signal.aborted) {
          dispatch({ type: 'taken' });
        }
      },
      (error: unknown) => {
        if (!handover.signal.aborted) {
          waitForRetry(error);
        }
      },
    );

    return () => handover.abort();
  }, [isCaptured, attempt, getSnapshot, dispatch]);

  return () => {
    if (isWaitingForRetryRef.current) {
      isWaitingForRetryRef.current = false;
      setAttempt((current) => current + 1);
    }
  };
}

type StartRequest = Omit<BeginOptions, 'seed'>;

interface CaptureSetupOptions {
  parts: VoiceCaptureParts;
  mode: VoiceCaptureMode;
  isAbandoned: () => boolean;
}

function useStartCapture({ parts, mode, isAbandoned }: CaptureSetupOptions) {
  const speechRecognizer = useSpeechRecognizer();
  const appLifecycle = useAppLifecycle();
  const { store, recognizer, telemetry, haptics } = parts;
  // 기능 확인이 실패하면 시작 옵션을 정하지 못한 채 멈춘다. 이어 듣기가 이 요청으로 확인부터 다시 한다
  const requestRef = useRef<StartRequest | null>(null);

  const clearRequest = () => {
    requestRef.current = null;
    recognizer.setStartOptions(null);
  };

  const startWithCapabilities = async (
    { locale, hintWords, recordingDirectory, canOpen }: StartRequest,
    isOutdated: () => boolean,
    purpose: 'start' | 'restore',
  ): Promise<boolean> => {
    const capabilities = await speechRecognizer.getCapabilities(mode, locale);
    if (isOutdated()) {
      return false;
    }
    if (appLifecycle.getCurrentState() === 'background') {
      leaveCapture(parts, 'app-background');
      return false;
    }
    const isOnDevice = capabilities.canRecognizeOnDevice;
    recognizer.setStartOptions({ locale, mode, hintWords, isOnDevice, recordingDirectory });
    if (!capabilities.isAvailable) {
      applyRecognizerError(parts, 'service-not-allowed');
      return false;
    }
    if (canOpen?.() === false) {
      clearRequest();
      resetCapture(parts, 'cancelled');
      return false;
    }
    recognizer.startAfterEnd();
    if (purpose === 'start') {
      haptics.impact('light');
      telemetry.started(locale, isOnDevice);
    }
    return true;
  };

  // 조건이 든 try는 React Compiler가 이 훅을 건너뛰게 해 실패를 Promise로 받는다
  const prepare = (request: StartRequest, purpose: 'start' | 'restore'): Promise<boolean> => {
    // 멈췄다 다시 준비해도 새 상태가 생긴다. 늦은 성공과 실패 모두 처음 준비하던 동안만 받는다
    const preparing = store.getSnapshot();
    const isOutdated = () => isAbandoned() || store.getSnapshot() !== preparing;

    return startWithCapabilities(request, isOutdated, purpose).catch((error: unknown) => {
      if (isOutdated()) {
        return false;
      }
      telemetry.capabilityCheckFailed(error);
      applyRecognizerError(parts, 'unknown');
      return false;
    });
  };

  const begin = async ({ seed, ...request }: BeginOptions): Promise<boolean> => {
    if (isAbandoned() || !VoiceCapturePolicy.canBegin(store.getSnapshot())) {
      return false;
    }
    requestRef.current = request;
    // 앞 듣기에서 정한 옵션으로 이어 듣지 않게 비운다. 이번 기능 확인이 끝나야 다시 정해진다
    recognizer.setStartOptions(null);
    store.dispatch({ type: 'prepare', ...(seed != null && { seed }) });
    if (appLifecycle.getCurrentState() === 'background') {
      leaveCapture(parts, 'app-background');
      return false;
    }
    return prepare(request, 'start');
  };

  const resume = () => {
    const request = requestRef.current;
    if (request == null || isAbandoned() || appLifecycle.getCurrentState() === 'background') {
      return;
    }
    const { previous, next } = store.dispatch({ type: 'resume' });
    if (previous === next) {
      return;
    }
    if (recognizer.getStartOptions() == null) {
      prepare(request, 'start');
    } else {
      recognizer.startAfterEnd();
    }
    if (previous.status === 'paused') {
      telemetry.resumed(previous.cause);
    }
  };

  const retryWithLocale = (locale: SpeechLocale) => {
    const request = requestRef.current;
    if (
      request == null ||
      isAbandoned() ||
      appLifecycle.getCurrentState() === 'background' ||
      VoiceCapturePolicy.findProblem(store.getSnapshot()) !== 'language-missing'
    ) {
      return false;
    }
    // 확인 뒤에 재개하면 그 사이 떠난 화면의 마이크가 열린다. 먼저 준비로 옮겨 멈춤·취소를 받는다
    store.dispatch({ type: 'resume' });
    recognizer.setStartOptions(null);
    requestRef.current = { ...request, locale };
    prepare(requestRef.current, 'restore');
    return true;
  };

  return { begin, resume, retryWithLocale, clearRequest };
}

interface PendingLocaleChange {
  locale: SpeechLocale;
  startOptions: SpeechStartOptions;
  change: Promise<void>;
}

/** 다음 구간부터 쓸 언어를 바꾼다. 듣는 중이면 구간을 닫아 그 `end`에서 새 언어로 다시 열리게 한다 */
function useChangeCaptureLocale({ parts, mode, isAbandoned }: CaptureSetupOptions) {
  const speechRecognizer = useSpeechRecognizer();
  const { store, recognizer, telemetry } = parts;
  // 확인이 끝나기 전에 같은 언어를 또 누르면 구간을 두 번 닫고 이벤트를 두 번 남긴다. 진행 중인 바꾸기를 함께 기다린다
  const pendingRef = useRef<PendingLocaleChange | null>(null);

  const cancelLocaleChange = () => {
    pendingRef.current = null;
  };

  const changeLocale = (locale: SpeechLocale) => {
    const startOptions = recognizer.getStartOptions();
    if (isAbandoned() || startOptions == null || startOptions.locale === locale) {
      cancelLocaleChange();
      return Promise.resolve();
    }
    const pending = pendingRef.current;
    if (pending?.locale === locale && pending.startOptions === startOptions) {
      return pending.change;
    }
    const applyLocale = async () => {
      const { canRecognizeOnDevice } = await speechRecognizer.getCapabilities(mode, locale);
      if (
        isAbandoned() ||
        pendingRef.current !== entry ||
        recognizer.getStartOptions() !== startOptions
      ) {
        return;
      }
      recognizer.setStartOptions({ ...startOptions, locale, isOnDevice: canRecognizeOnDevice });
      if (VoiceCapturePolicy.isActive(store.getSnapshot())) {
        telemetry.localeChanged(locale, canRecognizeOnDevice);
      }
      if (VoiceCapturePolicy.shouldRestartSegment(store.getSnapshot())) {
        recognizer.close({ releaseAfterMs: parts.releaseAfterMs });
      }
    };
    // 언어가 아니라 이 바꾸기 자체로 견준다. A → B → A에서 앞 A의 정리가 뒤 A의 표시를 지우지 않는다
    const entry: PendingLocaleChange = {
      locale,
      startOptions,
      change: applyLocale().finally(() => {
        if (pendingRef.current === entry) {
          pendingRef.current = null;
        }
      }),
    };
    pendingRef.current = entry;
    return entry.change;
  };

  return { changeLocale, cancelLocaleChange };
}

/** `isActive`인 동안 시간이 지나면 한 번 부른다. `restartKey`가 바뀌면 다시 잰다. 지연이 null이면 걸지 않는다 */
function useTimeoutWhile({
  isActive,
  getDelayMs,
  onTimeout,
  restartKey,
}: {
  isActive: boolean;
  getDelayMs: () => number | null;
  onTimeout: () => void;
  restartKey: number | null;
}) {
  const readDelayMs = useEffectEvent(getDelayMs);
  const handleTimeout = useEffectEvent(onTimeout);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const delayMs = readDelayMs();
    if (delayMs == null) {
      return;
    }
    const timer = setTimeout(() => handleTimeout(), delayMs);

    return () => clearTimeout(timer);
  }, [isActive, restartKey]);
}
