import { createEventChannel } from '@src/core/events/event-channel';
import type { AppLifecycleGateway } from '@src/core/ports/app-lifecycle-gateway';
import type { IdGenerator } from '@src/core/ports/id-generator';
import type { NetworkStatusGateway } from '@src/core/ports/network-status-gateway';
import { isFreeOfChargeError } from '@src/features/billing/subscription/domains/entitlement.error';
import { SECOND_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { diffMs, type Instant } from '@src/shared/date/instant';
import { isConnectivityError } from '@src/shared/errors';
import { createTimerSlots } from '@src/shared/utils/create-timer-slots';
import { match } from 'ts-pattern';

import { toVoiceNoteDigestInput } from '../apis/voice-plan.mapper';
import type { VoiceApi } from '../apis/voice.api';
import type { VoiceNoteDigestResult } from '../domains/voice-note-digest.model';
import {
  type DigestStopReason,
  type VoiceNote,
  VoiceNotePolicy,
} from '../domains/voice-note.model';
import { toDigestFailure } from '../domains/voice.error';
import type { VoiceNoteDraftRepository } from '../repositories/voice-note-draft.repository';

/** 서버는 끊긴 시도를 120초 뒤에 이어받는다. 125초부터가 그 뒤의 물음이다 */
const RESEND_AT_MS = [5, 20, 60, 125, 250, 550, 850].map((seconds) => seconds * SECOND_MS);
/** 서버가 이보다 오래 기다리라고 하면 화면을 붙잡지 않는다 */
const RATE_LIMIT_WAIT_MAX_MS = 125 * SECOND_MS;
const RESEND_DELAY_MIN_MS = SECOND_MS;

/** AI 데이터 이용 동의. 조립하는 곳이 조회 캐시로 만든다 */
export interface VoiceNoteDigestConsent {
  /** 동의하지 않은 것이 분명할 때만 true다. 아직 받지 못했으면 서버가 판단한다 */
  isWithdrawn(): boolean;
  subscribe(listener: () => void): () => void;
}

interface VoiceNoteDigestSessionPorts {
  voiceApi: Pick<VoiceApi, 'createVoiceNoteDigest'>;
  drafts: Pick<VoiceNoteDraftRepository, 'find' | 'findAll' | 'save'>;
  idGenerator: IdGenerator;
  appLifecycle: AppLifecycleGateway;
  networkStatus: NetworkStatusGateway;
  aiConsent: VoiceNoteDigestConsent;
  now: () => Instant;
  getTodayKey: () => DateKey;
}

export type VoiceNoteDigestEvent =
  | { type: 'finished'; draftId: string; result: VoiceNoteDigestResult }
  /** 스스로 다시 묻기를 그쳤다. `error`가 null이면 서버가 거절한 것이 아니라 앱이 멈췄다 */
  | { type: 'stopped'; draftId: string; error: unknown };

/** 한 녹음의 정리 한 차례. 답을 기다리는 동안에도, 다음 물음을 기다리는 동안에도 하나다 */
interface DigestRun {
  readonly accountId: string;
  readonly draftId: string;
  /** 다시 묻는 시각은 이 차례를 시작한 때부터 잰다. 답을 기다리다 앱에 돌아오면 그때부터 다시 잰다 */
  startedAt: Instant;
  readonly abortController: AbortController;
}

/** 녹음 정리를 맡는다. 화면을 닫아도 이어지게 앱에 하나이고, 상태는 녹음에 적어 앱을 다시 켜도 같은 키로 잇는다 */
export class VoiceNoteDigestSession {
  readonly #voiceApi: VoiceNoteDigestSessionPorts['voiceApi'];
  readonly #drafts: VoiceNoteDigestSessionPorts['drafts'];
  readonly #idGenerator: IdGenerator;
  readonly #appLifecycle: VoiceNoteDigestSessionPorts['appLifecycle'];
  readonly #networkStatus: NetworkStatusGateway;
  readonly #aiConsent: VoiceNoteDigestConsent;
  readonly #now: () => Instant;
  readonly #getTodayKey: () => DateKey;
  readonly #events = createEventChannel<VoiceNoteDigestEvent>('voice-note-digest');
  readonly #timers = createTimerSlots<string>();
  readonly #runs = new Map<string, DigestRun>();
  /** 연결되거나 앱이 앞으로 올 때 새 차례로 물을 것 */
  readonly #waiting = new Set<DigestRun>();
  #isOnline = true;
  #isInBackground = false;
  #stopWatching: (() => void) | null = null;

  constructor(ports: VoiceNoteDigestSessionPorts) {
    this.#voiceApi = ports.voiceApi;
    this.#drafts = ports.drafts;
    this.#idGenerator = ports.idGenerator;
    this.#appLifecycle = ports.appLifecycle;
    this.#networkStatus = ports.networkStatus;
    this.#aiConsent = ports.aiConsent;
    this.#now = ports.now;
    this.#getTodayKey = ports.getTodayKey;
  }

  subscribe = (listener: (event: VoiceNoteDigestEvent) => void): (() => void) =>
    this.#events.subscribe(listener);

  /** 사람이 정리하기를 눌렀다. 키가 기기에 남지 않으면 앱이 꺼진 뒤 두 번 차감될 수 있어 보내지 않고 false다 */
  start = (accountId: string, draftId: string): boolean => {
    if (this.#runs.has(draftId)) {
      return true;
    }
    const note = this.#drafts.find(accountId, draftId);
    if (note == null || !VoiceNotePolicy.canDigest(note)) {
      return false;
    }
    const sent = VoiceNotePolicy.withDigestSent(note, {
      newIdempotencyKey: this.#idGenerator.create(),
      now: this.#now(),
    });
    if (this.#drafts.save(accountId, sent) !== 'saved') {
      return false;
    }
    this.#run(accountId, draftId);
    return true;
  };

  /** 서버가 결과를 만들었다고 알렸다. 실패로 멈춘 것도 같은 키로 한 번 묻는다. 보낸 적이 없으면 묻지 않는다 */
  askAgain = (accountId: string, draftId: string): void => {
    const note = this.#drafts.find(accountId, draftId);
    if (note?.digestRequest == null) {
      return;
    }
    const run = this.#runs.get(draftId);
    const isAsking = run != null && !this.#waiting.has(run) && !this.#timers.has(draftId);
    if (isAsking) {
      return;
    }
    this.#forget(draftId);
    this.start(accountId, draftId);
  };

  /** 앱을 다시 켰다. 답을 모르는 정리를 같은 키로 잇는다. 사람이 풀어야 하는 것은 보내지 않는다 */
  resume = (accountId: string): void => {
    const digesting = this.#drafts
      .findAll(accountId)
      .filter(
        (note) => VoiceNotePolicy.getStatus(note) === 'digesting' && !this.#runs.has(note.draftId),
      );
    for (const note of digesting) {
      if (VoiceNotePolicy.canResumeDigest(note, this.#now())) {
        this.#run(accountId, note.draftId);
      } else {
        this.#drafts.save(
          accountId,
          VoiceNotePolicy.withDigestStopped(note, { reason: 'no-answer', isFreeOfCharge: false }),
        );
      }
    }
  };

  /** 세션이 끝났다. 키는 녹음에 남아 같은 사람이 돌아오면 `resume`이 잇는다 */
  dispose = (): void => {
    const runs = [...this.#runs.values()];
    for (const run of runs) {
      this.#forget(run.draftId);
      run.abortController.abort();
    }
  };

  #run = (accountId: string, draftId: string): void => {
    const run: DigestRun = {
      accountId,
      draftId,
      startedAt: this.#now(),
      abortController: new AbortController(),
    };
    this.#runs.set(draftId, run);
    this.#watch();
    this.#send(run);
  };

  #send = async (run: DigestRun): Promise<void> => {
    const note = this.#findCurrentNote(run);
    if (note?.digestRequest == null) {
      this.#forget(run.draftId);
      return;
    }
    if (this.#aiConsent.isWithdrawn()) {
      this.#stop(run, note, { reason: 'consent', error: null });
      return;
    }
    // 끊긴 채 보내면 답을 기다리는 1분 동안 다시 연결돼도 묻지 못하고, 뒤에서 보내면 OS가 답을 받기 전에 멈춘다
    if (!this.#isOnline || this.#isInBackground) {
      this.#waiting.add(run);
      return;
    }
    try {
      const result = await this.#voiceApi.createVoiceNoteDigest(
        toVoiceNoteDigestInput(note),
        note.digestRequest.idempotencyKey,
        run.abortController.signal,
      );
      if (result.ok) {
        this.#saveResult(run, result.value);
      } else {
        this.#settleFailure(run, result.error);
      }
    } catch (error) {
      this.#settleFailure(run, error);
    }
  };

  /** 기다리는 사이 지웠거나 로그아웃했으면 null이다. 늦은 답으로 되살리지 않는다 */
  #findCurrentNote = (run: DigestRun): VoiceNote | null =>
    this.#runs.get(run.draftId) === run ? this.#drafts.find(run.accountId, run.draftId) : null;

  #saveResult = (run: DigestRun, result: VoiceNoteDigestResult): void => {
    const note = this.#findCurrentNote(run);
    if (note == null) {
      this.#forgetRun(run);
      return;
    }
    const digested = VoiceNotePolicy.withDigestResult(note, result, this.#getTodayKey());
    // 차감한 결과를 잃지 않게 키를 둔 채 기다렸다가 저장 공간이 생기면 같은 결과를 다시 받는다
    if (this.#drafts.save(run.accountId, digested) === 'failed') {
      this.#waiting.add(run);
      return;
    }
    this.#forgetRun(run);
    this.#events.emit({ type: 'finished', draftId: run.draftId, result });
  };

  #settleFailure = (run: DigestRun, error: unknown): void => {
    const note = this.#findCurrentNote(run);
    if (note == null) {
      this.#forgetRun(run);
      return;
    }
    match(toDigestFailure(error))
      .with({ type: 'stale-key' }, () => {
        this.#drafts.save(run.accountId, VoiceNotePolicy.withoutDigestRequest(note));
        this.#forgetRun(run);
        this.#events.emit({ type: 'stopped', draftId: run.draftId, error });
      })
      .with({ type: 'refused' }, ({ reason }) => this.#stop(run, note, { reason, error }))
      .with({ type: 'rate-limited' }, ({ retryAfterMs }) => {
        if (retryAfterMs != null && retryAfterMs <= RATE_LIMIT_WAIT_MAX_MS) {
          this.#sendLater(run, note, { afterMs: retryAfterMs, error });
        } else {
          this.#stop(run, note, { reason: 'rate-limited', error });
        }
      })
      .with({ type: 'unfinished' }, () => {
        const elapsedMs = Math.max(0, diffMs(this.#now(), run.startedAt));
        const nextAtMs = RESEND_AT_MS.find((atMs) => elapsedMs < atMs);
        // 연결이 끊긴 채 시각표를 다 쓰지 않게 다시 연결될 때를 기다린다
        const isCutOff = isConnectivityError(error) && !this.#isOnline;
        const afterMs = nextAtMs == null || isCutOff ? null : nextAtMs - elapsedMs;
        this.#sendLater(run, note, { afterMs, error });
      })
      .exhaustive();
  };

  /** `afterMs`가 null이면 연결되거나 앱이 앞으로 올 때까지 기다린다 */
  #sendLater = (
    run: DigestRun,
    note: VoiceNote,
    { afterMs, error }: { afterMs: number | null; error: unknown },
  ): void => {
    if (!VoiceNotePolicy.canResumeDigest(note, this.#now())) {
      this.#stop(run, note, { reason: 'no-answer', error });
      return;
    }
    if (afterMs == null || this.#isInBackground) {
      this.#waiting.add(run);
      return;
    }
    this.#timers.set(run.draftId, () => this.#send(run), Math.max(RESEND_DELAY_MIN_MS, afterMs));
  };

  #stop = (
    run: DigestRun,
    note: VoiceNote,
    { reason, error }: { reason: DigestStopReason; error: unknown },
  ): void => {
    this.#drafts.save(
      run.accountId,
      VoiceNotePolicy.withDigestStopped(note, {
        reason,
        isFreeOfCharge: isFreeOfChargeError(error),
      }),
    );
    this.#forgetRun(run);
    this.#events.emit({ type: 'stopped', draftId: run.draftId, error });
  };

  /** 뒤에서는 타이머가 돌지 않게 거두고, 돌아올 때 새 차례로 묻는다 */
  #pauseTimers = (): void => {
    for (const run of this.#runs.values()) {
      if (this.#timers.has(run.draftId)) {
        this.#timers.clear(run.draftId);
        this.#waiting.add(run);
      }
    }
  };

  /** 뒤에 있던 시간으로 시각표를 다 쓰면 끊긴 답을 다시 묻지 못한다 */
  #restartSchedules = (): void => {
    for (const run of this.#runs.values()) {
      run.startedAt = this.#now();
    }
  };

  /** 기다리던 것을 새 차례로 묻는다. 시각표도 처음부터 다시 잰다 */
  #askWaiting = (): void => {
    const waiting = [...this.#waiting];
    for (const { accountId, draftId } of waiting) {
      this.#forget(draftId);
      this.#run(accountId, draftId);
    }
  };

  /** 동의를 거두면 다음 물음을 멈춘다. 이미 보낸 요청은 서버가 끝내므로 답을 기다린다 */
  #stopUnsentIfWithdrawn = (): void => {
    if (!this.#aiConsent.isWithdrawn()) {
      return;
    }
    const unsent = [...this.#runs.values()].filter(
      (run) => this.#timers.has(run.draftId) || this.#waiting.has(run),
    );
    for (const run of unsent) {
      const note = this.#findCurrentNote(run);
      if (note == null) {
        this.#forget(run.draftId);
      } else {
        this.#stop(run, note, { reason: 'consent', error: null });
      }
    }
  };

  /** 맡은 정리가 있는 동안만 구독한다 */
  #watch = (): void => {
    if (this.#stopWatching != null) {
      return;
    }
    this.#isInBackground = this.#appLifecycle.getCurrentState() === 'background';
    const unsubscribes = [
      this.#appLifecycle.subscribe((state) => {
        this.#isInBackground = state === 'background';
        if (state === 'background') {
          this.#pauseTimers();
        } else if (state === 'active') {
          this.#restartSchedules();
          this.#askWaiting();
        }
      }),
      this.#networkStatus.subscribe((isOnline) => {
        const isReconnected = isOnline && !this.#isOnline;
        this.#isOnline = isOnline;
        if (isReconnected) {
          this.#askWaiting();
        }
      }),
      this.#aiConsent.subscribe(this.#stopUnsentIfWithdrawn),
    ];
    this.#stopWatching = () => {
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    };
  };

  /** 늦은 답이 같은 녹음의 새 차례를 지우지 않게 내 차례일 때만 지운다 */
  #forgetRun = (run: DigestRun): void => {
    if (this.#runs.get(run.draftId) === run) {
      this.#forget(run.draftId);
    }
  };

  #forget = (draftId: string): void => {
    const run = this.#runs.get(draftId);
    if (run != null) {
      this.#waiting.delete(run);
    }
    this.#timers.clear(draftId);
    this.#runs.delete(draftId);
    if (this.#runs.size === 0) {
      this.#stopWatching?.();
      this.#stopWatching = null;
      this.#isOnline = true;
    }
  };
}
