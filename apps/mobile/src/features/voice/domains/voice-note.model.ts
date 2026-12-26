import {
  PLAN_APPLICATION_RETENTION_DAYS,
  SPEECH_LOCALES,
  VOICE_DIGEST_REPLAY_HOURS,
  VOICE_NOTE_DURATION_TOLERANCE_SECONDS,
  VOICE_RECORDING_RETENTION_DAYS,
} from '@aido/api/vocabulary';
import { DAY_MS, HOUR_MS, SECOND_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import {
  diffMs,
  fromEpochMs,
  hasInstantPassed,
  type Instant,
  instantSchema,
  toEpochMs,
} from '@src/shared/date/instant';
import { toDateKey } from '@src/shared/date/zoned';
import { maxBy, orderBy, sumBy } from 'es-toolkit';
import { z } from 'zod';

import { planRequestKeySchema } from './plan-request.model';
import {
  createPlanReviewDraft,
  type PlanReviewDraft,
  PlanReviewDraftPolicy,
  savedPlanReviewDraftSchema,
} from './plan-review-draft.model';
import { type PlannedTodo, plannedTodoSchema } from './planned-action.model';
import type { VoiceCaptureSeed } from './voice-capture.model';
import {
  type VoiceNoteDigestResult,
  type VoiceNoteKeyPoint,
  voiceNoteDigestSchema,
} from './voice-note-digest.model';
import { VoicePlanPolicy } from './voice-plan.model';
import { createVoiceTranscript } from './voice-transcript.model';

export const speechLocaleSchema = z.enum(SPEECH_LOCALES);
type SpeechLocale = z.infer<typeof speechLocaleSchema>;

export const voiceNoteDraftIdSchema = z.string().min(1).brand<'VoiceNoteDraftId'>();

// 구간은 녹음 시작부터라 다시 듣기와 같은 시계를 쓴다
export const voiceNoteSentenceSchema = z.object({
  text: z.string(),
  startMs: z.int().nonnegative(),
  endMs: z.int().nonnegative(),
  isBookmarked: z.boolean(),
  // 신뢰도를 주지 않는 기기는 비어 있다
  lowConfidenceWords: z.array(z.string()),
});
export type VoiceNoteSentence = z.infer<typeof voiceNoteSentenceSchema>;

// 멈췄다 이어 들으면 인식기가 파일을 새로 써서 조각마다 노트 시계의 시작을 든다
const voiceNoteRecordingSchema = z.object({
  fileName: z.string().min(1),
  startMs: z.int().nonnegative(),
});
export type VoiceNoteRecording = z.infer<typeof voiceNoteRecordingSchema>;

const digestStopReasonSchema = z.enum([
  'ai',
  'too-long',
  'quota',
  'consent',
  'rate-limited',
  'no-answer',
]);
/** 스스로 다시 묻기를 그친 까닭 */
export type DigestStopReason = z.infer<typeof digestStopReasonSchema>;

// 앱을 다시 켜도 같은 멱등 키를 써 차감이 겹치지 않는다. 1.19.0까지는 키만 남겨 나머지는 기본값으로 읽는다
const voiceNoteDigestRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
  /** `sent`는 답을 몰라 스스로 다시 묻고, `failed`는 사람이 누를 때까지 보내지 않는다 */
  status: z.enum(['sent', 'failed']).default('failed'),
  sentAt: instantSchema.nullable().default(null),
  failure: digestStopReasonSchema.nullable().default(null),
  /** 서버가 차감하지 않았다고 알렸을 때만 true다 */
  isFreeOfCharge: z.boolean().default(false),
  isAnnounced: z.boolean().default(false),
});

/** 보낸 그대로 적는다. 1.19.0까지는 키와 지문만 남겨 나머지는 null이고 스스로 다시 보내지 않는다 */
const voiceNotePlanApplyRequestSchema = planRequestKeySchema.extend({
  actions: z.array(plannedTodoSchema).min(1).nullable().default(null),
  fallbackCategoryId: z.int().positive().nullable().default(null),
  sentAt: instantSchema.nullable().default(null),
  /** 답을 모르면 `sent`, 서버가 거절했으면 `failed` */
  status: z.enum(['sent', 'failed']).nullable().default(null),
});
export type VoiceNotePlanApplyRequest = z.infer<typeof voiceNotePlanApplyRequestSchema>;

const voiceNoteMemoSaveRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
});

// 녹음 파일은 폴더를 바꿔도 찾도록 파일 이름만 가진다
export const voiceNoteSchema = z.object({
  draftId: voiceNoteDraftIdSchema,
  locale: speechLocaleSchema,
  createdAt: instantSchema,
  durationMs: z.int().nonnegative(),
  sentences: z.array(voiceNoteSentenceSchema),
  recordings: z.array(voiceNoteRecordingSchema),
  digest: voiceNoteDigestSchema.nullable(),
  digestRequest: voiceNoteDigestRequestSchema.nullable(),
  planDraft: savedPlanReviewDraftSchema.nullable(),
  // 1.19.0까지의 정리한 노트에는 이 칸이 없다. 이제 와서 끝났다고 알리지 않는다
  isDigestAnnounced: z.boolean().default(true),
  planApplyRequest: voiceNotePlanApplyRequestSchema.nullable(),
  appliedAt: instantSchema.nullable(),
  // 이 칸이 생기기 전에 저장한 초안은 null이다
  appliedTodoCount: z.int().nonnegative().nullable(),
  // 메모로 저장하던 1.19.0까지의 기록이다. 읽기만 한다
  memoSaveRequest: voiceNoteMemoSaveRequestSchema.nullable(),
  memoSavedAt: instantSchema.nullable(),
});
export type VoiceNote = z.infer<typeof voiceNoteSchema>;

interface CreateVoiceNoteInput {
  draftId: string;
  locale: SpeechLocale;
  createdAt: Instant;
}

export function createVoiceNote({ draftId, locale, createdAt }: CreateVoiceNoteInput): VoiceNote {
  return {
    draftId: voiceNoteDraftIdSchema.parse(draftId),
    locale,
    createdAt,
    durationMs: 0,
    sentences: [],
    recordings: [],
    digest: null,
    digestRequest: null,
    planDraft: null,
    isDigestAnnounced: true,
    planApplyRequest: null,
    appliedAt: null,
    appliedTodoCount: null,
    memoSaveRequest: null,
    memoSavedAt: null,
  };
}

function isSentenceAtKeyPoint(sentence: VoiceNoteSentence, startMs: number) {
  return sentence.startMs <= startMs && startMs < sentence.endMs;
}

/** `sound-only`는 글자로 옮긴 말이 없어 정리할 수 없는 노트다 */
export type VoiceNoteStatus =
  | 'sound-only'
  | 'not-digested'
  | 'digesting'
  | 'digest-failed'
  | 'digested';

/** 다시 들을 소리. 소리를 저장한 적이 없는지 지웠는지는 기록에 없다. `expired`는 보관 기한도 지났다 */
export type VoiceNoteSound = 'playable' | 'expired' | 'missing';

/** 답을 모르는 요청을 스스로 이어 가는 시간 */
const DIGEST_RESEND_WINDOW_MS = VOICE_DIGEST_REPLAY_HOURS * HOUR_MS;

/** 답을 모르는 저장을 스스로 한 번 더 보내는 시간 */
const APPLY_RESEND_WINDOW_MS = DAY_MS;
/** 서버가 저장 키를 기억하는 시간. 지나면 같은 키로 보내도 할 일이 또 생긴다 */
const APPLY_RETENTION_MS = PLAN_APPLICATION_RETENTION_DAYS * DAY_MS;

/** `resend`는 같은 키로 한 번 더 보낸다, `may-have-applied`는 이미 추가됐을 수 있어 사람이 고른다 */
type VoiceNoteApplyRecovery =
  | { type: 'none' }
  | { type: 'may-have-applied' }
  | {
      type: 'resend';
      request: Pick<VoiceNotePlanApplyRequest, 'idempotencyKey' | 'fingerprint'> & {
        actions: PlannedTodo[];
        fallbackCategoryId: number;
      };
    };

type VoiceNotePlanStatus =
  | { status: 'applied' }
  | { status: 'no-todos' }
  | { status: 'lost' }
  | { status: 'reviewable'; planDraft: PlanReviewDraft };

/** 한도에서 멈춘 녹음은 마지막 확인과 멈춤 사이만큼 짧게 남는다 */
const LIMIT_STOP_TOLERANCE_MS = SECOND_MS;

/** 서버가 길이를 볼 때 봐 주는 여유. 앱이 먼저 막아 될 정리를 못 하게 하지 않는다 */
const DIGEST_DURATION_TOLERANCE_MS = VOICE_NOTE_DURATION_TOLERANCE_SECONDS * SECOND_MS;

const RECORDING_RETENTION_MS = VOICE_RECORDING_RETENTION_DAYS * DAY_MS;

/** 글자 없이 실패한 채 앱을 끄면 남는 고아 녹음 파일의 보관 시간. 쓰는 중인 파일만 피하면 되어 짧다 */
const VOICE_RECORDING_ORPHAN_RETENTION_MS = HOUR_MS;

// 어느 초안도 가리키지 않는 녹음 파일의 보관 기한. 수정 시각을 모르면 기한이 지난 것으로 본다
export function isOrphanRecordingFileExpired(modifiedAtMs: number | null, now: Instant): boolean {
  return (
    modifiedAtMs == null || toEpochMs(now) - modifiedAtMs >= VOICE_RECORDING_ORPHAN_RETENTION_MS
  );
}

// 읽지 못한 초안의 녹음 파일의 보관 기한. 만든 때를 몰라 수정 시각으로 재고, 그것도 모르면 지우지 않는다
export function isUnreadableNoteRecordingFileExpired(
  modifiedAtMs: number | null,
  now: Instant,
): boolean {
  return modifiedAtMs != null && toEpochMs(now) - modifiedAtMs >= RECORDING_RETENTION_MS;
}

export const VoiceNotePolicy = {
  withSentences(
    note: VoiceNote,
    sentences: readonly VoiceNoteSentence[],
    durationMs: number,
  ): VoiceNote {
    return { ...note, sentences: [...sentences], durationMs };
  },

  withRecordings(note: VoiceNote, recordings: readonly VoiceNoteRecording[]): VoiceNote {
    return { ...note, recordings: [...recordings] };
  },

  /** 보내기 전에 적는다. 앞서 보낸 키가 있으면 그 키를 이어 써 두 번 차감되지 않는다 */
  withDigestSent(
    note: VoiceNote,
    { newIdempotencyKey, now }: { newIdempotencyKey: string; now: Instant },
  ): VoiceNote {
    return {
      ...note,
      digestRequest: {
        idempotencyKey: note.digestRequest?.idempotencyKey ?? newIdempotencyKey,
        status: 'sent',
        sentAt: now,
        failure: null,
        isFreeOfCharge: false,
        isAnnounced: false,
      },
    };
  },

  withDigestStopped(
    note: VoiceNote,
    { reason, isFreeOfCharge }: { reason: DigestStopReason; isFreeOfCharge: boolean },
  ): VoiceNote {
    return note.digestRequest == null
      ? note
      : {
          ...note,
          digestRequest: {
            ...note.digestRequest,
            status: 'failed',
            failure: reason,
            isFreeOfCharge,
          },
        };
  },

  /** 키를 버리면 다음에 누를 때 새로 차감한다. 서버가 그 키를 모른다고 답했을 때만 쓴다 */
  withoutDigestRequest(note: VoiceNote): VoiceNote {
    return { ...note, digestRequest: null };
  },

  /** 답을 모르는 정리만 24시간 동안 스스로 이어 간다. 처음 보낸 때부터 잰다 */
  canResumeDigest(note: VoiceNote, now: Instant): boolean {
    const sentAt = note.digestRequest?.sentAt;
    return (
      this.getStatus(note) === 'digesting' &&
      sentAt != null &&
      diffMs(now, sentAt) < DIGEST_RESEND_WINDOW_MS
    );
  },

  getStatus(note: VoiceNote): VoiceNoteStatus {
    if (note.digest != null) {
      return 'digested';
    }
    if (!this.hasText(note)) {
      return 'sound-only';
    }
    if (note.digestRequest?.status === 'sent') {
      return 'digesting';
    }
    // 까닭이 없는 `failed`는 1.19.0이 남긴 키다. 횟수나 동의에서 멈춘 것은 아직 정리를 시작하지 않은 것이다
    const failure = note.digestRequest?.failure ?? null;
    return failure == null || failure === 'quota' || failure === 'consent'
      ? 'not-digested'
      : 'digest-failed';
  },

  /** 앱 안에서 한 번 알릴 것. 정리가 끝났거나 실패했는데 아직 보이지 않았다 */
  findDigestNotice(note: VoiceNote): 'ready' | 'failed' | null {
    const status = this.getStatus(note);
    if (status === 'digested') {
      return note.isDigestAnnounced ? null : 'ready';
    }
    return status === 'digest-failed' && note.digestRequest?.isAnnounced === false
      ? 'failed'
      : null;
  },

  withDigestAnnounced(note: VoiceNote): VoiceNote {
    return {
      ...note,
      isDigestAnnounced: true,
      digestRequest:
        note.digestRequest == null ? null : { ...note.digestRequest, isAnnounced: true },
    };
  },

  /** 보내도 길이 때문에 거절된다. 한도가 null이면 끝이 없다 */
  isTooLongToDigest(note: VoiceNote, maxSeconds: number | null): boolean {
    return (
      maxSeconds != null && maxSeconds * SECOND_MS + DIGEST_DURATION_TOLERANCE_MS < note.durationMs
    );
  },

  /** 보낸 키에 글자를 더하면 서버가 다른 내용으로 보고 거절한다(AI_1318) */
  canContinueRecording(note: VoiceNote): boolean {
    return note.digest == null && note.digestRequest == null;
  },

  /** 무료 길이를 채워 끝난 녹음을, 구독해 길어진 한도까지 이어 녹음할 수 있다. 한도가 null이면 끝이 없다 */
  canContinuePastFreeLimit(
    note: VoiceNote,
    { freeMaxSeconds, maxSeconds }: { freeMaxSeconds: number | null; maxSeconds: number | null },
  ): boolean {
    if (freeMaxSeconds == null || !this.canContinueRecording(note)) {
      return false;
    }
    const wasStoppedByFreeLimit =
      freeMaxSeconds * SECOND_MS - LIMIT_STOP_TOLERANCE_MS <= note.durationMs;
    const hasTimeLeft = maxSeconds == null || note.durationMs < maxSeconds * SECOND_MS;
    const isLimitRaised = maxSeconds == null || freeMaxSeconds < maxSeconds;
    return wasStoppedByFreeLimit && isLimitRaised && hasTimeLeft;
  },

  withPlanDraft(note: VoiceNote, planDraft: PlanReviewDraft | null): VoiceNote {
    return { ...note, planDraft };
  },

  /** `today`는 결과를 받은 날이다. 녹음한 뒤 지나간 날짜의 할 일은 꺼 둔다 */
  withDigestResult(note: VoiceNote, result: VoiceNoteDigestResult, today: DateKey): VoiceNote {
    const keyPoints = result.keyPoints.map(({ text, startMs }, index) => ({
      id: `key-point-${index + 1}`,
      text,
      startMs,
      isBookmarked:
        startMs != null &&
        note.sentences.some(
          (sentence) => sentence.isBookmarked && isSentenceAtKeyPoint(sentence, startMs),
        ),
    }));

    return {
      ...note,
      digest: { title: result.title, summary: result.summary, keyPoints },
      digestRequest: null,
      isDigestAnnounced: false,
      planDraft: PlanReviewDraftPolicy.withPastTodosDeselected(
        createPlanReviewDraft(VoicePlanPolicy.withMemosAsTodos(result.plan, { startDate: today })),
        today,
      ),
    };
  },

  withPlanApplyRequest(
    note: VoiceNote,
    planApplyRequest: VoiceNotePlanApplyRequest | null,
  ): VoiceNote {
    return { ...note, planApplyRequest };
  },

  /** 서버가 거절했다. 저장되지 않은 것이 분명해 스스로 다시 보내지 않는다 */
  withPlanApplyRefused(note: VoiceNote): VoiceNote {
    return note.planApplyRequest == null
      ? note
      : { ...note, planApplyRequest: { ...note.planApplyRequest, status: 'failed' } };
  },

  getApplyRecovery(note: VoiceNote, now: Instant): VoiceNoteApplyRecovery {
    const request = note.planApplyRequest;
    if (request == null || request.status === 'failed') {
      return { type: 'none' };
    }
    const elapsedMs = diffMs(now, request.sentAt ?? note.createdAt);
    // 메모 카드를 뺀 요청은 앞의 요청과 내용이 달라 같은 키로 물을 수 없다
    const hasLostMemo =
      request.status == null &&
      note.planDraft != null &&
      PlanReviewDraftPolicy.hasMemo(note.planDraft);
    if (APPLY_RETENTION_MS <= elapsedMs || hasLostMemo) {
      return { type: 'may-have-applied' };
    }
    const { idempotencyKey, fingerprint, actions, fallbackCategoryId } = request;
    return elapsedMs < APPLY_RESEND_WINDOW_MS && actions != null && fallbackCategoryId != null
      ? { type: 'resend', request: { idempotencyKey, fingerprint, actions, fallbackCategoryId } }
      : { type: 'none' };
  },

  withAppliedAt(note: VoiceNote, appliedAt: Instant, appliedTodoCount: number): VoiceNote {
    return { ...note, appliedAt, appliedTodoCount, planDraft: null, planApplyRequest: null };
  },

  /** 추가한 할 일을 되돌렸다. 고르던 카드로 돌아가고, 다시 추가하면 새 키로 보낸다 */
  withApplyUndone(note: VoiceNote, planDraft: PlanReviewDraft): VoiceNote {
    return { ...note, appliedAt: null, appliedTodoCount: null, planDraft, planApplyRequest: null };
  },

  // 정리했는데 저장할 할 일이 없다. 요약은 남았고 횟수는 썼다. 카드를 읽지 못한 경우(`planDraft`가 null)와 구분한다
  hasEmptyPlan(note: VoiceNote): boolean {
    return (
      note.digest != null &&
      note.appliedAt == null &&
      note.planDraft != null &&
      PlanReviewDraftPolicy.getTodoCount(note.planDraft) === 0
    );
  },

  getPlanStatus(note: VoiceNote, timezone: string): VoiceNotePlanStatus {
    if (note.appliedAt != null) {
      return { status: 'applied' };
    }
    if (note.planDraft == null) {
      return { status: 'lost' };
    }
    if (this.hasEmptyPlan(note)) {
      return { status: 'no-todos' };
    }
    const spokenDate = toDateKey(note.createdAt, timezone);
    return {
      status: 'reviewable',
      planDraft: PlanReviewDraftPolicy.withoutMemos(note.planDraft, spokenDate),
    };
  },

  /** 추가하기 전에는 카드 중 할 일 수, 추가한 뒤에는 추가한 수다. 수를 남기기 전에 추가한 노트는 알 수 없어 null이다 */
  findTodoCount(note: VoiceNote): number | null {
    if (note.appliedAt != null) {
      return note.appliedTodoCount;
    }
    return note.planDraft == null ? 0 : PlanReviewDraftPolicy.getTodoCount(note.planDraft);
  },

  getMarkCount(note: VoiceNote): number {
    return note.sentences.filter(({ isBookmarked }) => isBookmarked).length;
  },

  // findLastIndex처럼 첫 문장 앞이면 -1이다
  getSentenceIndexAt(note: VoiceNote, positionMs: number): number {
    return note.sentences.findLastIndex(({ startMs }) => startMs <= positionMs);
  },

  /** 다른 앱으로 내보내는 글. 제목, 요약, 핵심을 줄로 잇는다 */
  findDigestText(note: VoiceNote): string | null {
    if (note.digest == null) {
      return null;
    }
    const { title, summary, keyPoints } = note.digest;
    const text = [title, summary, ...keyPoints.map((keyPoint) => `- ${keyPoint.text}`)]
      .filter((line) => line.trim() !== '')
      .join('\n');

    return text === '' ? null : text;
  },

  findDigestTitle(note: VoiceNote): string | null {
    return note.digest == null || note.digest.title === '' ? null : note.digest.title;
  },

  withoutRecordings(note: VoiceNote): VoiceNote {
    return { ...note, recordings: [] };
  },

  getRecordingSizeBytes(note: VoiceNote, sizes: Readonly<Record<string, number>>): number {
    return sumBy(note.recordings, ({ fileName }) => sizes[fileName] ?? 0);
  },

  // 요약을 받은 노트는 결과 화면, 아직이면 정리 화면이다
  isDigested(note: VoiceNote): boolean {
    return note.digest != null;
  },

  hasText(note: VoiceNote): boolean {
    return note.sentences.some((sentence) => sentence.text.trim() !== '');
  },

  /** 소리만 있는 녹음에서 소리를 지우면 남는 것이 없어 녹음을 통째로 지운다 */
  canRemoveSound(note: VoiceNote): boolean {
    return note.recordings.length > 0 && this.hasText(note);
  },

  /** 글자나 소리가 있는 노트. 정리할 것이 위, 그 안에서는 최근에 만든 것부터다 */
  getListedNotes(notes: readonly VoiceNote[]): VoiceNote[] {
    return orderBy(
      notes.filter((note) => this.hasText(note) || note.recordings.length > 0),
      [(note) => (this.canDigest(note) ? 0 : 1), (note) => toEpochMs(note.createdAt)],
      ['asc', 'desc'],
    );
  },

  canDigest(note: VoiceNote): boolean {
    return note.digest == null && this.hasText(note);
  },

  // 다시 듣기 파일이 남아 있고 길이를 아는 노트. 파일이 실제로 있는지는 저장소가 확인한다
  canPlayRecording(note: VoiceNote): boolean {
    return note.recordings.length > 0 && note.durationMs > 0;
  },

  /** 파일이 실제로 있는지(`hasFile`)는 부르는 쪽이 기기에서 확인한다 */
  getSound(note: VoiceNote, { hasFile, now }: { hasFile: boolean; now: Instant }): VoiceNoteSound {
    if (hasFile && this.canPlayRecording(note)) {
      return 'playable';
    }
    return note.recordings.length === 0 && hasInstantPassed(this.getRecordingExpiresAt(note), now)
      ? 'expired'
      : 'missing';
  },

  findKeyPointAt(note: VoiceNote, positionMs: number): VoiceNoteKeyPoint | null {
    if (note.digest == null) {
      return null;
    }

    const passed = note.digest.keyPoints.filter(
      (keyPoint) => keyPoint.startMs != null && keyPoint.startMs <= positionMs,
    );

    return maxBy(passed.toReversed(), (keyPoint) => keyPoint.startMs ?? 0) ?? null;
  },

  // 이어 말하기의 시작 상태. 저장된 문장을 확정된 글자로, 저장된 길이를 이미 들은 시간으로 잇는다
  toCaptureSeed(note: VoiceNote): VoiceCaptureSeed {
    return {
      transcript: createVoiceTranscript({
        sentences: note.sentences.map(({ text }) => text),
      }),
      elapsedMs: note.durationMs,
    };
  },

  // 글자와 요약은 사람이 지울 때까지 남고 소리만 기한이 있다
  getRecordingExpiresAt(note: VoiceNote): Instant {
    return fromEpochMs(toEpochMs(note.createdAt) + RECORDING_RETENTION_MS);
  },

  // 소리가 남은 노트만이다. 소리가 없는 노트까지 고르면 앱을 켤 때마다 다시 저장한다
  isRecordingExpired(note: VoiceNote, now: Instant): boolean {
    return note.recordings.length > 0 && hasInstantPassed(this.getRecordingExpiresAt(note), now);
  },
};
