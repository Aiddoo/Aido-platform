import { MEMO_LIMITS, SPEECH_LOCALES, VOICE_RECORDING_RETENTION_DAYS } from '@aido/api/vocabulary';
import { DAY_MS, HOUR_MS } from '@src/shared/constants/time-units';
import {
  fromEpochMs,
  hasInstantPassed,
  type Instant,
  instantSchema,
  toEpochMs,
} from '@src/shared/date/instant';
import { maxBy, orderBy, sumBy } from 'es-toolkit';
import { z } from 'zod';

import {
  type PlanReviewDraft,
  PlanReviewDraftPolicy,
  planReviewDraftSchema,
} from './plan-review-draft.model';
import type { PlannedMemo } from './planned-action.model';
import type { VoiceCaptureSeed } from './voice-capture.model';
import {
  type VoiceNoteDigestResult,
  type VoiceNoteKeyPoint,
  voiceNoteDigestSchema,
} from './voice-note-digest.model';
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

// 앱을 다시 켜도 같은 멱등 키를 써 차감이 겹치지 않는다
const voiceNoteDigestRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
});
export type VoiceNoteDigestRequest = z.infer<typeof voiceNoteDigestRequestSchema>;

// 카드를 고쳐서 보내면 새 키를 쓰도록 내용 지문을 함께 든다
const voiceNotePlanApplyRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
  fingerprint: z.string(),
});
export type VoiceNotePlanApplyRequest = z.infer<typeof voiceNotePlanApplyRequestSchema>;

const voiceNoteMemoSaveRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
});
export type VoiceNoteMemoSaveRequest = z.infer<typeof voiceNoteMemoSaveRequestSchema>;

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
  planDraft: planReviewDraftSchema.nullable(),
  planApplyRequest: voiceNotePlanApplyRequestSchema.nullable(),
  appliedAt: instantSchema.nullable(),
  // 이 칸이 생기기 전에 저장한 초안은 null이다
  appliedTodoCount: z.int().nonnegative().nullable(),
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

type VoiceNotePlanStatus =
  | { status: 'applied' }
  | { status: 'no-todos' }
  | { status: 'lost' }
  | { status: 'reviewable'; planDraft: PlanReviewDraft };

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

  withDigestRequest(note: VoiceNote, digestRequest: VoiceNoteDigestRequest | null): VoiceNote {
    return { ...note, digestRequest };
  },

  withPlanDraft(note: VoiceNote, planDraft: PlanReviewDraft | null): VoiceNote {
    return { ...note, planDraft };
  },

  withDigestResult(
    note: VoiceNote,
    result: VoiceNoteDigestResult,
    planDraft: PlanReviewDraft,
  ): VoiceNote {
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
      planDraft,
    };
  },

  withPlanApplyRequest(
    note: VoiceNote,
    planApplyRequest: VoiceNotePlanApplyRequest | null,
  ): VoiceNote {
    return { ...note, planApplyRequest };
  },

  withAppliedAt(note: VoiceNote, appliedAt: Instant, appliedTodoCount: number): VoiceNote {
    return { ...note, appliedAt, appliedTodoCount, planDraft: null, planApplyRequest: null };
  },

  hasAppliedOnlyMemo(note: VoiceNote): boolean {
    return note.appliedAt != null && note.appliedTodoCount === 0;
  },

  withMemoSaveRequest(
    note: VoiceNote,
    memoSaveRequest: VoiceNoteMemoSaveRequest | null,
  ): VoiceNote {
    return { ...note, memoSaveRequest };
  },

  withMemoSavedAt(note: VoiceNote, memoSavedAt: Instant): VoiceNote {
    return { ...note, memoSavedAt, memoSaveRequest: null };
  },

  // 정리했는데 저장할 할 일이 없다. 요약은 남았고 횟수는 썼다. 카드를 읽지 못한 경우(`planDraft`가 null)와 구분한다
  hasEmptyPlan(note: VoiceNote): boolean {
    return (
      note.digest != null &&
      note.appliedAt == null &&
      note.planDraft != null &&
      !PlanReviewDraftPolicy.hasTodo(note.planDraft)
    );
  },

  getPlanStatus(note: VoiceNote): VoiceNotePlanStatus {
    if (note.appliedAt != null) {
      return { status: 'applied' };
    }
    if (this.hasEmptyPlan(note) && (note.planDraft?.form.actions.length ?? 0) === 0) {
      return { status: 'no-todos' };
    }
    return note.planDraft == null
      ? { status: 'lost' }
      : { status: 'reviewable', planDraft: note.planDraft };
  },

  /** 추가하기 전에는 카드 중 할 일 수, 추가한 뒤에는 추가한 수다. 수를 남기기 전에 추가한 노트는 알 수 없어 null이다 */
  findTodoCount(note: VoiceNote): number | null {
    if (note.appliedAt != null) {
      return note.appliedTodoCount;
    }
    return note.planDraft == null ? 0 : PlanReviewDraftPolicy.getTodoCount(note.planDraft);
  },

  getCharacterCount(note: VoiceNote): number {
    return sumBy(note.sentences, ({ text }) => text.length);
  },

  getMarkCount(note: VoiceNote): number {
    return note.sentences.filter(({ isBookmarked }) => isBookmarked).length;
  },

  // findLastIndex처럼 첫 문장 앞이면 -1이다
  getSentenceIndexAt(note: VoiceNote, positionMs: number): number {
    return note.sentences.findLastIndex(({ startMs }) => startMs <= positionMs);
  },

  // 정리한 내용을 메모 한 장으로 만든다. 제목이 비면 서버가 제목 없는 메모로 저장한다
  findDigestMemo(note: VoiceNote): PlannedMemo | null {
    if (note.digest == null) {
      return null;
    }
    const { title, summary, keyPoints } = note.digest;
    const content = [summary, ...keyPoints.map((keyPoint) => `- ${keyPoint.text}`)]
      .filter((line) => line.trim() !== '')
      .join('\n')
      .slice(0, MEMO_LIMITS.MAX_CONTENT_LENGTH);

    return content === ''
      ? null
      : { type: 'create-memo', actionId: 'voice-note-memo', title, content };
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

  // 글자가 있는 노트만 최근에 만든 것부터 보인다
  getListedNotes(notes: readonly VoiceNote[]): VoiceNote[] {
    return orderBy(
      notes.filter((note) => this.hasText(note)),
      [(note) => toEpochMs(note.createdAt)],
      ['desc'],
    );
  },

  canDigest(note: VoiceNote): boolean {
    return note.digest == null && this.hasText(note);
  },

  // 다시 듣기 파일이 남아 있고 길이를 아는 노트. 파일이 실제로 있는지는 저장소가 확인한다
  canPlayRecording(note: VoiceNote): boolean {
    return note.recordings.length > 0 && note.durationMs > 0;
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
