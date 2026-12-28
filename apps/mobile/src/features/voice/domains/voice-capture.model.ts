import { SPEECH_ERROR_CODES } from '@aido/api/vocabulary';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { match, P } from 'ts-pattern';
import { z } from 'zod';

import {
  createVoiceTranscript,
  type SpeechResult,
  type VoiceTranscript,
  VoiceTranscriptPolicy,
  voiceTranscriptSchema,
} from './voice-transcript.model';

// 인식기가 오류 없이 답하지 않아 앱이 세션을 끝낸 이유. 인식기 오류 코드와 섞지 않아 버그로 보고하지 않는다
const RECOGNIZER_UNRESPONSIVE_REASONS = ['preparing-timeout', 'restart-loop'] as const;
export type RecognizerUnresponsiveReason = (typeof RECOGNIZER_UNRESPONSIVE_REASONS)[number];

type SpeechErrorCode = (typeof SPEECH_ERROR_CODES)[number];

const voiceCaptureFailureReasonSchema = z.enum([
  ...SPEECH_ERROR_CODES,
  ...RECOGNIZER_UNRESPONSIVE_REASONS,
]);
export type VoiceCaptureFailureReason = z.infer<typeof voiceCaptureFailureReasonSchema>;

const voicePauseCauseSchema = z.enum([
  'app-background',
  'interrupted',
  'user',
  'limit',
  // 기기에 자리가 없어 들은 글자를 저장하지 못했다
  'storage-full',
]);
export type VoicePauseCause = z.infer<typeof voicePauseCauseSchema>;

const captureBaseSchema = z.object({
  transcript: voiceTranscriptSchema,
  // 이미 끝난 듣기 구간들의 합(ms)
  elapsedMs: z.int().nonnegative(),
  pauseCount: z.int().nonnegative(),
});

const listeningProgressSchema = captureBaseSchema.omit({ transcript: true }).extend({
  status: z.literal('listening'),
  listeningSince: z.number(),
});

// 어느 상태에서도 들은 글자(transcript)는 지우지 않는다
export const voiceCaptureStateSchema = z.discriminatedUnion('status', [
  captureBaseSchema.extend({ status: z.literal('idle') }),
  captureBaseSchema.extend({ status: z.literal('preparing') }),
  listeningProgressSchema.extend({ transcript: voiceTranscriptSchema }),
  captureBaseSchema.extend({ status: z.literal('paused'), cause: voicePauseCauseSchema }),
  captureBaseSchema.extend({ status: z.literal('finalizing') }),
  // 마지막 글자까지 받았다. 들은 쪽이 글자를 가져갈 때까지 들고 있다
  captureBaseSchema.extend({ status: z.literal('captured') }),
  captureBaseSchema.extend({
    status: z.literal('failed'),
    reason: voiceCaptureFailureReasonSchema,
  }),
]);
export type VoiceCaptureState = z.infer<typeof voiceCaptureStateSchema>;

// 듣는 중에는 자막만 바뀐다. 멈춘 뒤에는 늦게 도착한 글자도 끝내기 가능 여부에 반영한다.
export type VoiceCaptureProgress =
  | z.infer<typeof listeningProgressSchema>
  | Exclude<VoiceCaptureState, { status: 'listening' }>;

/** 마이크를 쓰지 못한 까닭 */
export type MicProblem = 'permission-off' | 'recognizer-missing' | 'language-missing' | 'offline';

export interface VoiceCaptureSeed {
  transcript: VoiceTranscript;
  elapsedMs: number;
}

export type VoiceCaptureEvent =
  | { type: 'prepare'; seed?: VoiceCaptureSeed }
  | { type: 'start'; at: number }
  | { type: 'result'; result: SpeechResult }
  | { type: 'pause'; cause: VoicePauseCause; at: number }
  | { type: 'resume' }
  | { type: 'finish'; at: number }
  | { type: 'end' }
  /** `isStopRequested`: 이 구간은 앱이 이미 stop을 불렀다 */
  | { type: 'error'; code: SpeechErrorCode; at: number; isStopRequested?: boolean }
  | { type: 'unresponsive'; reason: RecognizerUnresponsiveReason; at: number }
  /** 들은 쪽이 글자를 가져갔다 */
  | { type: 'taken' }
  | { type: 'cancel' };

export function createVoiceCaptureState(): VoiceCaptureState {
  return {
    status: 'idle',
    transcript: createVoiceTranscript(),
    elapsedMs: 0,
    pauseCount: 0,
  };
}

function toFinishedSegment(state: VoiceCaptureState, at: number) {
  const { transcript, pauseCount } = state;
  return { transcript, elapsedMs: VoiceCapturePolicy.getElapsedMs(state, at), pauseCount };
}

function toFailed(
  state: VoiceCaptureState,
  reason: VoiceCaptureFailureReason,
  at: number,
): VoiceCaptureState {
  const segment = toFinishedSegment(state, at);
  return {
    ...segment,
    transcript: VoiceTranscriptPolicy.withInterimFinalized(segment.transcript),
    status: 'failed',
    reason,
  };
}

// 들은 글자가 없으면 넘길 것이 없어 처음으로 간다
function toFinalized(state: VoiceCaptureState): VoiceCaptureState {
  const { elapsedMs, pauseCount } = state;
  const transcript = VoiceTranscriptPolicy.withInterimFinalized(state.transcript);
  return {
    transcript,
    elapsedMs,
    pauseCount,
    status: VoiceTranscriptPolicy.isTranscriptEmpty(transcript) ? 'idle' : 'captured',
  };
}

// Android 인식기는 stop 뒤 마지막 결과 대신 ERROR_CLIENT를 주기도 해 앱이 멈춘 구간의 client는 정상 종료로 본다
interface RecognizerError {
  code: SpeechErrorCode;
  /** 이 구간은 앱이 이미 stop을 불렀다 */
  isStopRequested?: boolean;
}

function isStopAcknowledgement(
  state: VoiceCaptureState,
  { code, isStopRequested = false }: RecognizerError,
): boolean {
  return (
    code === 'client' &&
    (isStopRequested || state.status === 'finalizing' || state.status === 'paused')
  );
}

/** 이 오류가 나면 앱이 고칠 일이 아니라 버그·기기 문제라 Sentry 이벤트로 남긴다 */
const RECOGNIZER_FAILURE_CODES: ReadonlySet<SpeechErrorCode> = new Set([
  'audio-capture',
  'client',
  'busy',
  'service-not-allowed',
  'unknown',
]);

/** 인식기 구간이 끝났을 때 세션이 이어서 할 일 */
type SegmentEndAction = 'start-deferred' | 'restart-segment' | 'finalize';

export const VoiceCapturePolicy = {
  canBegin(state: VoiceCaptureState): boolean {
    return state.status === 'idle';
  },

  // 인식기가 시작을 알리기를 기다린다. 이때만 인식기를 열고, 그 사이 그만뒀으면 열지 않는다
  isAwaitingStart(state: VoiceCaptureState): boolean {
    return state.status === 'preparing';
  },

  // 앞 구간의 end를 기다리던 시작이 먼저다. 사용자가 끝내지 않은 구간은 다시 열고 끝내던 구간은 마무리한다
  findSegmentEndAction(
    state: VoiceCaptureState,
    isStartDeferred: boolean,
  ): SegmentEndAction | null {
    if (isStartDeferred) {
      return 'start-deferred';
    }
    if (this.shouldRestartSegment(state)) {
      return 'restart-segment';
    }
    return state.status === 'finalizing' ? 'finalize' : null;
  },

  // 듣기를 연 뒤의 취소만 세션의 결과다. 처음 상태와 이미 끝낸 듣기의 취소는 듣기의 끝이 아니다
  shouldReportCancel(state: VoiceCaptureState): boolean {
    return state.status !== 'idle' && state.status !== 'captured';
  },

  // 열려 있던 세션이 글자를 넘기지 않고 처음으로 돌아왔다. 넘긴 끝내기는 captured를 거치므로 들은 글자 없이 끝난 것이다
  hasEndedEmpty(
    state: VoiceCaptureProgress,
    { previous }: { previous: VoiceCaptureProgress },
  ): boolean {
    return state.status === 'idle' && previous.status !== 'idle' && previous.status !== 'captured';
  },

  /** 마이크를 쓰지 못한 까닭 가운데 사용자에게 알릴 것. 잠깐의 오류와 침묵은 null이다 */
  findProblem(state: VoiceCaptureState): MicProblem | null {
    if (state.status !== 'failed') {
      return null;
    }
    return match(state.reason)
      .returnType<MicProblem | null>()
      .with('not-allowed', () => 'permission-off')
      .with('service-not-allowed', () => 'recognizer-missing')
      .with('language-not-supported', () => 'language-missing')
      .with('network', () => 'offline')
      .otherwise(() => null);
  },

  getElapsedMs(state: VoiceCaptureProgress, now: number): number {
    return state.status === 'listening'
      ? state.elapsedMs + Math.max(0, now - state.listeningSince)
      : state.elapsedMs;
  },

  isRecognizerFailure(state: VoiceCaptureState, error: RecognizerError): boolean {
    return RECOGNIZER_FAILURE_CODES.has(error.code) && !isStopAcknowledgement(state, error);
  },

  reduceVoiceCapture(state: VoiceCaptureState, event: VoiceCaptureEvent): VoiceCaptureState {
    return match([state, event] as const)
      .returnType<VoiceCaptureState>()
      .with([{ status: 'idle' }, { type: 'prepare' }], ([current, { seed }]) => ({
        ...current,
        ...seed,
        status: 'preparing',
      }))
      .with([{ status: P.union('paused', 'failed') }, { type: 'resume' }], ([current]) => ({
        transcript: VoiceTranscriptPolicy.withInterimFinalized(current.transcript),
        elapsedMs: current.elapsedMs,
        pauseCount: current.pauseCount,
        status: 'preparing',
      }))
      .with([{ status: 'preparing' }, { type: 'start' }], ([current, { at }]) => ({
        transcript: current.transcript,
        elapsedMs: current.elapsedMs,
        pauseCount: current.pauseCount,
        status: 'listening',
        listeningSince: at,
      }))
      .with(
        [{ status: P.union('listening', 'paused', 'finalizing') }, { type: 'result' }],
        ([current, { result }]) => {
          const transcript = VoiceTranscriptPolicy.applyResult(current.transcript, result);
          return transcript === current.transcript ? current : { ...current, transcript };
        },
      )
      // 여는 사이에 떠나도 멈춘다. 그대로 두면 떠난 뒤에 마이크가 열린다
      .with(
        [{ status: P.union('preparing', 'listening') }, { type: 'pause' }],
        ([current, { cause, at }]) => ({
          ...toFinishedSegment(current, at),
          pauseCount: current.pauseCount + 1,
          status: 'paused',
          cause,
        }),
      )
      .with(
        [{ status: P.union('preparing', 'listening') }, { type: 'finish' }],
        ([current, { at }]) => ({
          ...toFinishedSegment(current, at),
          status: 'finalizing',
        }),
      )
      // final 없이 구간이 끝나면 다음 구간의 글자가 덮지 않게 듣던 글자를 먼저 확정한다
      .with([{ status: 'listening' }, { type: 'end' }], ([current]) => ({
        ...current,
        transcript: VoiceTranscriptPolicy.withInterimFinalized(current.transcript),
      }))
      .with([{ status: 'paused' }, { type: 'finish' }], ([current]) => toFinalized(current))
      .with([{ status: 'failed' }, { type: 'finish' }], ([current]) => toFinalized(current))
      .with([{ status: 'finalizing' }, { type: 'end' }], ([current]) => toFinalized(current))
      .with(
        [{ status: P.union('preparing', 'listening', 'finalizing') }, { type: 'error' }],
        ([current, { code, at, isStopRequested }]) =>
          match(code)
            .returnType<VoiceCaptureState>()
            .with('no-speech', 'speech-timeout', 'aborted', () => current)
            .with('client', () =>
              isStopAcknowledgement(current, { code, isStopRequested })
                ? current
                : toFailed(current, code, at),
            )
            .with('interrupted', () =>
              current.status === 'listening'
                ? {
                    ...toFinishedSegment(current, at),
                    pauseCount: current.pauseCount + 1,
                    status: 'paused',
                    cause: 'interrupted',
                  }
                : toFailed(current, code, at),
            )
            .otherwise(() => toFailed(current, code, at)),
      )
      .with(
        [{ status: P.union('preparing', 'listening') }, { type: 'unresponsive' }],
        ([current, { reason, at }]) => toFailed(current, reason, at),
      )
      .with([{ status: 'captured' }, { type: 'taken' }], () => createVoiceCaptureState())
      .with([P._, { type: 'cancel' }], () => createVoiceCaptureState())
      .otherwise(([current]) => current);
  },

  // 듣기가 끝났는데 사용자가 끝내지 않았다면(침묵·인식기 제한 시간) 같은 세션을 다시 연다
  shouldRestartSegment(state: VoiceCaptureState): boolean {
    return state.status === 'listening';
  },

  isActive(state: VoiceCaptureState): boolean {
    return (
      state.status === 'preparing' ||
      state.status === 'listening' ||
      state.status === 'paused' ||
      state.status === 'finalizing'
    );
  },

  isWrappingUp(state: VoiceCaptureProgress): boolean {
    return state.status === 'finalizing' || state.status === 'captured';
  },

  canFinish(state: VoiceCaptureState): boolean {
    return (
      (state.status === 'listening' || state.status === 'paused' || state.status === 'failed') &&
      !VoiceTranscriptPolicy.isTranscriptEmpty(state.transcript)
    );
  },

  canResume(state: VoiceCaptureState): boolean {
    return match(state)
      .with({ status: 'paused' }, () => true)
      .with(
        {
          status: 'failed',
          reason: P.union('not-allowed', 'service-not-allowed', 'language-not-supported'),
        },
        () => false,
      )
      .with({ status: 'failed' }, () => true)
      .otherwise(() => false);
  },

  // 마이크·음성 인식이 꺼져 멈췄다. 이어서 듣기 전에 설정에서 켜야 한다
  isBlockedByPermission(state: VoiceCaptureState): boolean {
    return (
      state.status === 'failed' &&
      (state.reason === 'not-allowed' || state.reason === 'service-not-allowed')
    );
  },

  canResumeWithinLimit(state: VoiceCaptureState, limitMs: number | null): boolean {
    return this.canResume(state) && (limitMs == null || state.elapsedMs < limitMs);
  },

  shouldAutoFinish(
    state: VoiceCaptureState,
    { silentMs, silenceLimitMs }: { silentMs: number; silenceLimitMs: number },
  ): boolean {
    return this.canFinish(state) && silentMs >= silenceLimitMs;
  },

  // 일시정지를 지나도 앞서 들은 시간을 뺀 만큼만 더 듣는다
  getRemainingCaptureMs(
    state: VoiceCaptureState,
    { maxSeconds, now }: { maxSeconds: number; now: number },
  ): number {
    return Math.max(0, maxSeconds * SECOND_MS - this.getElapsedMs(state, now));
  },
};
