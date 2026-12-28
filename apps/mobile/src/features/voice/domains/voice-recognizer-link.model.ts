import { SECOND_MS } from '@src/shared/constants/time-units';
import { match } from 'ts-pattern';
import { z } from 'zod';

import type { VoiceCaptureState } from './voice-capture.model';

/** 인식기 음량 표본(0..1, 50ms마다) 하나가 이 값 이상이면 말소리로 본다. 침묵 자동 마무리와 멈춤 감시가 함께 쓴다 */
const SPEAKING_VOLUME_THRESHOLD = 0.18;

/** 음량이 커도 이만큼 새 글자가 없으면 말이 아니라 주변 소리로 본다. 시끄러운 곳에서도 자동으로 마무리되게 한다 */
const SPEECH_TEXT_GRACE_MS = 1_500;

// Android는 멈춘 동안 no-match도 end도 주지 않아, 말소리는 들리는데 글자가 없으면 시간으로 멈춤을 알고 다시 연다
const VOICE_STALL_RESTART = {
  // QA 로그에서 말 구간이 약 3초마다 닫혀 두 구간 길이다
  textlessMs: 6 * SECOND_MS,
  // 기침·문소리 몇 번으로는 닿지 않는 말소리 합
  voicedMs: 3 * SECOND_MS,
  // 음량은 50ms마다 온다. 이보다 벌어진 틈은 들은 시간으로 세지 않는다
  maxSampleGapMs: 250,
  // 시끄러운 곳에서 녹음 파일이 잘게 쪼개지지 않게 한다
  minIntervalMs: 30 * SECOND_MS,
} as const;

/** 이 안에 end가 이만큼 연달아 오면 다시 열어도 소용없는 세션이다 */
const VOICE_RESTART_LOOP = { windowMs: 400, limit: 4 } as const;

const voiceStallWatchSchema = z.object({
  // 마지막 글자를 받았거나 구간이 열린 시각
  lastTextAt: z.number(),
  // 그 뒤로 말소리 크기로 들린 시간의 합(ms)
  voicedMs: z.number().nonnegative(),
  lastSampleAt: z.number().nullable(),
  // 조용할 때는 다시 열지 않는다
  isVoiceAudible: z.boolean(),
  // 글자가 오면 인식기가 살아난 것이라 지운다
  lastRestartAt: z.number().nullable(),
});
export type VoiceStallWatch = z.infer<typeof voiceStallWatchSchema>;

export function createVoiceStallWatch(
  now: number,
  lastRestartAt: number | null = null,
): VoiceStallWatch {
  return { lastTextAt: now, voicedMs: 0, lastSampleAt: null, isVoiceAudible: false, lastRestartAt };
}

/** 인식기와 세션의 연결 상태. 화면에 보이지 않고 시각은 호출한 쪽이 넘긴다 */
export interface VoiceRecognizerLink {
  /** 인식기에 시작을 맡긴 뒤 `end`를 아직 받지 못했다 */
  isRunning: boolean;
  /** 지금 구간에 앱이 stop을 불렀다. 그 구간의 `end`나 다음 시작까지 유지한다 */
  isStopRequested: boolean;
  /** abort로 끊은 구간의 `end`가 아직 오지 않았다. 바로 새 구간을 열면 그 `end`가 새 구간의 시작보다 먼저 온다 */
  isAbortEndPending: boolean;
  lastStartedAt: number;
  quickEndCount: number;
  lastTextAt: number | null;
  lastTranscript: string;
  stallWatch: VoiceStallWatch;
}

/** 음량 표본 하나. `level`은 0..1, `at`은 받은 시각이다 */
export interface VolumeSample {
  level: number;
  at: number;
}

export type VoiceRecognizerLinkEvent =
  /** 준비를 마치고 인식기에 시작을 맡겼다. 재시작 횟수와 멈춤 감시를 새로 센다 */
  | { type: 'start-requested'; at: number }
  /** 사용자가 끝내지 않았는데 구간이 끝나 같은 세션을 다시 열었다 */
  | { type: 'segment-restarted'; at: number }
  | { type: 'started'; at: number }
  | { type: 'stop-requested' }
  /** 글자 없이 말소리만 들려 구간을 닫는다 */
  | { type: 'stall-restarted'; at: number }
  /** abort로 마이크를 놓았다. `end`를 기다리지 않고 끝난 것으로 본다 */
  | { type: 'aborted' }
  | { type: 'ended' }
  | { type: 'text-heard'; transcript: string; at: number }
  | ({ type: 'volume-sampled' } & VolumeSample);

export function createVoiceRecognizerLink(): VoiceRecognizerLink {
  return {
    isRunning: false,
    isStopRequested: false,
    isAbortEndPending: false,
    lastStartedAt: 0,
    quickEndCount: 0,
    lastTextAt: null,
    lastTranscript: '',
    stallWatch: createVoiceStallWatch(0),
  };
}

function getQuickEndCount(link: VoiceRecognizerLink, now: number): number {
  return now - link.lastStartedAt < VOICE_RESTART_LOOP.windowMs ? link.quickEndCount + 1 : 0;
}

export const VoiceRecognizerLinkPolicy = {
  withVolumeSample(link: VoiceRecognizerLink, { level, at }: VolumeSample): VoiceRecognizerLink {
    const watch = link.stallWatch;
    const isVoiceAudible = level >= SPEAKING_VOLUME_THRESHOLD;
    const gapMs = watch.lastSampleAt == null ? 0 : Math.max(0, at - watch.lastSampleAt);
    const voicedGapMs = isVoiceAudible && gapMs <= VOICE_STALL_RESTART.maxSampleGapMs ? gapMs : 0;
    return {
      ...link,
      stallWatch: {
        ...watch,
        voicedMs: watch.voicedMs + voicedGapMs,
        lastSampleAt: at,
        isVoiceAudible,
      },
    };
  },

  withTextHeard(link: VoiceRecognizerLink, transcript: string, at: number): VoiceRecognizerLink {
    return {
      ...link,
      lastTranscript: transcript,
      lastTextAt: transcript === link.lastTranscript ? link.lastTextAt : at,
      // stop 뒤에 온 마지막 결과는 살아 있다는 뜻이 아니다. 다시 연 간격을 지우지 않는다
      stallWatch: link.isStopRequested
        ? link.stallWatch
        : { ...createVoiceStallWatch(at), lastSampleAt: link.stallWatch.lastSampleAt },
    };
  },

  // 파형은 움직이는데 글자가 오지 않으면 구간을 다시 연다. 앱이 stop을 부른 구간은 곧 end가 와서 열지 않는다
  shouldRestartStalledRecognizer(
    { isStopRequested, stallWatch: watch }: VoiceRecognizerLink,
    state: Pick<VoiceCaptureState, 'status'>,
    now: number,
  ): boolean {
    return (
      !isStopRequested &&
      state.status === 'listening' &&
      watch.isVoiceAudible &&
      watch.voicedMs >= VOICE_STALL_RESTART.voicedMs &&
      now - watch.lastTextAt >= VOICE_STALL_RESTART.textlessMs &&
      (watch.lastRestartAt == null ||
        now - watch.lastRestartAt >= VOICE_STALL_RESTART.minIntervalMs)
    );
  },

  // 시작을 맡긴 구간이 없는데 온 시작 신호는 이미 끊은 앞 구간의 것이다. 받으면 연 적 없는 구간을 듣는 중으로 본다
  shouldAcceptStart(link: VoiceRecognizerLink): boolean {
    return link.isRunning;
  },

  // 새 구간은 시작을 먼저 알린다. 시작 전에 온 `end`는 앞에서 끊은 구간의 것이라 새 구간을 닫지 않는다
  isEndOfAbortedSegment(link: VoiceRecognizerLink): boolean {
    return link.isRunning && link.isAbortEndPending;
  },

  isRestartLooping(link: VoiceRecognizerLink, now: number): boolean {
    return getQuickEndCount(link, now) >= VOICE_RESTART_LOOP.limit;
  },

  // 음량이 말소리만큼 크고, 글자가 아직 없거나 방금 왔으면 말하는 중이다. 글자가 끊긴 큰 소리는 주변 소리다
  isSpeaking({ lastTextAt }: VoiceRecognizerLink, { level, at }: VolumeSample): boolean {
    return (
      level >= SPEAKING_VOLUME_THRESHOLD &&
      (lastTextAt == null || at - lastTextAt < SPEECH_TEXT_GRACE_MS)
    );
  },

  reduceRecognizerLink(
    link: VoiceRecognizerLink,
    event: VoiceRecognizerLinkEvent,
  ): VoiceRecognizerLink {
    return match(event)
      .returnType<VoiceRecognizerLink>()
      .with({ type: 'start-requested' }, ({ at }) => ({
        ...link,
        isRunning: true,
        isStopRequested: false,
        lastStartedAt: at,
        quickEndCount: 0,
        stallWatch: createVoiceStallWatch(at),
      }))
      .with({ type: 'segment-restarted' }, ({ at }) => ({
        ...link,
        isRunning: true,
        isStopRequested: false,
        lastStartedAt: at,
        quickEndCount: getQuickEndCount(link, at),
      }))
      .with({ type: 'started' }, ({ at }) => ({
        ...link,
        isAbortEndPending: false,
        stallWatch: createVoiceStallWatch(at, link.stallWatch.lastRestartAt),
      }))
      .with({ type: 'stop-requested' }, () => ({ ...link, isStopRequested: true }))
      .with({ type: 'stall-restarted' }, ({ at }) => ({
        ...link,
        stallWatch: createVoiceStallWatch(at, at),
      }))
      .with({ type: 'aborted' }, () => ({
        ...link,
        isRunning: false,
        isStopRequested: false,
        isAbortEndPending: true,
      }))
      .with({ type: 'ended' }, () =>
        this.isEndOfAbortedSegment(link)
          ? link
          : { ...link, isRunning: false, isStopRequested: false, isAbortEndPending: false },
      )
      .with({ type: 'text-heard' }, ({ transcript, at }) =>
        this.withTextHeard(link, transcript, at),
      )
      .with({ type: 'volume-sampled' }, (sample) => this.withVolumeSample(link, sample))
      .exhaustive();
  },
};
