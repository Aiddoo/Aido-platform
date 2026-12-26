import { DAY_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';
import { ZodError } from 'zod';

import {
  createVoiceNoteDigest,
  createSpokenVoiceNote,
  createVoiceNoteKeyPoint,
  createVoiceNoteSentence,
} from '../__tests__/voice-note.fixtures';
import { createPlanApplyRequest, createPlannedMemo } from '../__tests__/voice.fixtures';
import { savedPlanReviewDraftSchema } from './plan-review-draft.model';
import {
  createVoiceNote,
  isOrphanRecordingFileExpired,
  isUnreadableNoteRecordingFileExpired,
  VoiceNotePolicy,
} from './voice-note.model';
import { voicePlanSchema } from './voice-plan.model';

const createPlanDraftWithActions = (actions: object[]) =>
  savedPlanReviewDraftSchema.parse({
    omittedTodoCount: 0,
    form: { actions: actions.map((action) => ({ ...action, isSelected: true })) },
  });
const createPlanDraftWithoutActions = () => createPlanDraftWithActions([]);
const createPlanDraftWithTodo = () =>
  createPlanDraftWithActions([createPlannedTodo('todo-1', '운동')]);

const createPlannedTodo = (actionId: string, title: string) => ({
  type: 'create-todo',
  actionId,
  title,
  startDate: '2026-11-05',
  endDate: null,
  scheduledTime: null,
  repeat: null,
  visibility: null,
  priority: 'NONE',
  reminderMinutes: null,
  items: [],
  categoryId: null,
  duplicateOfTodoId: null,
});

const spokenSentences = [
  createVoiceNoteSentence({ text: '하나', startMs: 1_000, isBookmarked: true }),
  createVoiceNoteSentence({ text: '두번째', startMs: 5_000 }),
];

describe('isOrphanRecordingFileExpired', () => {
  const now = toInstant('2026-11-05T01:00:00.000Z');

  it.each([
    { scenario: '수정 시각을 모르는 파일', modifiedAtMs: null, expected: true },
    {
      scenario: '수정한 지 1시간이 되기 직전',
      modifiedAtMs: Date.parse('2026-11-05T00:00:00.001Z'),
      expected: false,
    },
    {
      scenario: '수정한 지 1시간이 되는 순간',
      modifiedAtMs: Date.parse('2026-11-05T00:00:00.000Z'),
      expected: true,
    },
  ])('$scenario이면 만료인지: $expected', ({ modifiedAtMs, expected }) => {
    // When
    const result = isOrphanRecordingFileExpired(modifiedAtMs, now);

    // Then
    expect(result).toBe(expected);
  });
});

describe('isUnreadableNoteRecordingFileExpired', () => {
  const now = toInstant('2026-12-01T00:00:00.000Z');

  it.each([
    { scenario: '수정 시각을 모르는 파일', modifiedAtMs: null, expected: false },
    {
      scenario: '수정한 지 30일이 되기 직전',
      modifiedAtMs: Date.parse('2026-11-01T00:00:00.001Z'),
      expected: false,
    },
    {
      scenario: '수정한 지 30일이 되는 순간',
      modifiedAtMs: Date.parse('2026-11-01T00:00:00.000Z'),
      expected: true,
    },
  ])('$scenario이면 만료인지: $expected', ({ modifiedAtMs, expected }) => {
    // When
    const result = isUnreadableNoteRecordingFileExpired(modifiedAtMs, now);

    // Then
    expect(result).toBe(expected);
  });
});

describe('createVoiceNote', () => {
  it('글자·녹음·정리·저장 기록이 모두 비어 있는 새 노트를 만든다', () => {
    // Given
    const createdAt = toInstant('2026-11-01T00:00:00.000Z');

    // When
    const note = createVoiceNote({
      draftId: 'draft-1',
      locale: 'ko-KR',
      createdAt,
    });

    // Then
    expect(note).toEqual({
      draftId: 'draft-1',
      locale: 'ko-KR',
      createdAt,
      durationMs: 0,
      sentences: [],
      recordings: [],
      digest: null,
      digestRequest: null,
      isDigestAnnounced: true,
      planDraft: null,
      planApplyRequest: null,
      appliedAt: null,
      appliedTodoCount: null,
      memoSaveRequest: null,
      memoSavedAt: null,
    });
  });

  it('빈 초안 id로는 노트를 만들지 않는다', () => {
    // Given
    const createdAt = toInstant('2026-11-01T00:00:00.000Z');

    // When
    const create = () => createVoiceNote({ draftId: '', locale: 'ko-KR', createdAt });

    // Then
    expect(create).toThrow(ZodError);
  });
});

describe('VoiceNotePolicy', () => {
  describe('findDigestText', () => {
    it('제목, 요약, 핵심 포인트를 줄로 잇는다', () => {
      // Given
      const note = createSpokenVoiceNote({
        digest: createVoiceNoteDigest({
          title: '회의',
          summary: '요약',
          keyPoints: [createVoiceNoteKeyPoint({ text: '포인트' })],
        }),
      });

      // When
      const text = VoiceNotePolicy.findDigestText(note);

      // Then
      expect(text).toBe('회의\n요약\n- 포인트');
    });

    it('정리하기 전이면 내보낼 글이 없다', () => {
      // When
      const text = VoiceNotePolicy.findDigestText(createSpokenVoiceNote());

      // Then
      expect(text).toBeNull();
    });
  });

  describe('getListedNotes', () => {
    it('최근에 만든 노트부터 보인다', () => {
      // Given
      const older = createSpokenVoiceNote({
        draftId: 'older',
        createdAt: toInstant('2026-11-01T00:00:00.000Z'),
      });
      const newer = createSpokenVoiceNote({
        draftId: 'newer',
        createdAt: toInstant('2026-11-02T00:00:00.000Z'),
      });

      // When
      const notes = VoiceNotePolicy.getListedNotes([older, newer]);

      // Then
      expect(notes.map((note) => note.draftId)).toEqual(['newer', 'older']);
    });

    it('소리만 있는 노트도 보이고 글자도 소리도 없으면 뺀다', () => {
      // Given
      const soundOnly = createSpokenVoiceNote({ draftId: 'sound-only', sentences: [] });
      const empty = createSpokenVoiceNote({ draftId: 'empty', sentences: [], recordings: [] });

      // When
      const notes = VoiceNotePolicy.getListedNotes([empty, soundOnly]);

      // Then
      expect(notes.map((note) => note.draftId)).toEqual(['sound-only']);
    });

    it('나중에 정리한 노트보다 아직 정리하지 않은 노트가 위다', () => {
      // Given
      const digested = createSpokenVoiceNote({
        draftId: 'digested',
        createdAt: toInstant('2026-11-02T00:00:00.000Z'),
        digest: createVoiceNoteDigest(),
      });
      const undigested = createSpokenVoiceNote({ draftId: 'undigested' });

      // When
      const notes = VoiceNotePolicy.getListedNotes([digested, undigested]);

      // Then
      expect(notes.map((note) => note.draftId)).toEqual(['undigested', 'digested']);
    });
  });

  describe('getStatus', () => {
    const request = {
      idempotencyKey: 'digest-key',
      status: 'failed',
      sentAt: null,
      failure: null,
      isFreeOfCharge: false,
      isAnnounced: false,
    } as const;

    it.each([
      ['보낸 적이 없다', { digestRequest: null }, 'not-digested'],
      ['1.19.0이 키만 남겼다', { digestRequest: request }, 'not-digested'],
      ['답을 기다린다', { digestRequest: { ...request, status: 'sent' as const } }, 'digesting'],
      [
        '서버가 실패로 답했다',
        { digestRequest: { ...request, failure: 'ai' as const } },
        'digest-failed',
      ],
      ['요약을 받았다', { digest: createVoiceNoteDigest() }, 'digested'],
      ['글자가 없다', { sentences: [] }, 'sound-only'],
    ])('%s', (_case, overrides, expected) => {
      // When
      const status = VoiceNotePolicy.getStatus(createSpokenVoiceNote(overrides));

      // Then
      expect(status).toBe(expected);
    });
  });

  describe('정리 요청 기록', () => {
    const now = toInstant('2026-11-05T12:00:00.000Z');

    it('처음 보낼 때는 새 키를, 다시 보낼 때는 앞의 키를 쓴다', () => {
      // Given
      const note = createSpokenVoiceNote();

      // When
      const sent = VoiceNotePolicy.withDigestSent(note, { newIdempotencyKey: 'key-1', now });
      const resent = VoiceNotePolicy.withDigestSent(sent, { newIdempotencyKey: 'key-2', now });

      // Then
      expect(sent.digestRequest).toMatchObject({
        idempotencyKey: 'key-1',
        status: 'sent',
        sentAt: now,
      });
      expect(resent.digestRequest?.idempotencyKey).toBe('key-1');
    });

    it('실패해도 키를 남기고, 다시 보내면 실패한 까닭을 지운다', () => {
      // Given
      const sent = VoiceNotePolicy.withDigestSent(createSpokenVoiceNote(), {
        newIdempotencyKey: 'key-1',
        now,
      });

      // When
      const stopped = VoiceNotePolicy.withDigestStopped(sent, {
        reason: 'ai',
        isFreeOfCharge: true,
      });
      const resent = VoiceNotePolicy.withDigestSent(stopped, { newIdempotencyKey: 'key-2', now });

      // Then
      expect(stopped.digestRequest).toMatchObject({
        idempotencyKey: 'key-1',
        status: 'failed',
        failure: 'ai',
        isFreeOfCharge: true,
      });
      expect(resent.digestRequest).toMatchObject({ failure: null, isFreeOfCharge: false });
    });

    it('보낸 노트에는 이어서 녹음할 수 없다', () => {
      // Given
      const note = createSpokenVoiceNote();
      const sent = VoiceNotePolicy.withDigestSent(note, { newIdempotencyKey: 'key-1', now });

      // When
      const canContinue = [note, sent].map((each) => VoiceNotePolicy.canContinueRecording(each));

      // Then
      expect(canContinue).toEqual([true, false]);
    });

    it('실패는 한 번만 알린다', () => {
      // Given
      const sent = VoiceNotePolicy.withDigestSent(createSpokenVoiceNote(), {
        newIdempotencyKey: 'key-1',
        now,
      });
      const stopped = VoiceNotePolicy.withDigestStopped(sent, {
        reason: 'ai',
        isFreeOfCharge: true,
      });

      // When
      const shown = VoiceNotePolicy.withDigestAnnounced(stopped);

      // Then
      expect(VoiceNotePolicy.findDigestNotice(stopped)).toBe('failed');
      expect(VoiceNotePolicy.findDigestNotice(shown)).toBeNull();
    });
  });

  describe('canResumeDigest', () => {
    it.each([
      ['24시간 직전이면 이어 간다', DAY_MS - 1, true],
      ['24시간이 되면 그만둔다', DAY_MS, false],
    ])('%s', (_case, elapsedMs, expected) => {
      // Given
      const sentAt = toInstant('2026-11-05T12:00:00.000Z');
      const sent = VoiceNotePolicy.withDigestSent(createSpokenVoiceNote(), {
        newIdempotencyKey: 'key-1',
        now: sentAt,
      });

      // When
      const result = VoiceNotePolicy.canResumeDigest(
        sent,
        fromEpochMs(toEpochMs(sentAt) + elapsedMs),
      );

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('getApplyRecovery', () => {
    const sentAt = toInstant('2026-11-05T12:00:00.000Z');
    const after = (elapsedMs: number) => fromEpochMs(toEpochMs(sentAt) + elapsedMs);
    const request = createPlanApplyRequest({ sentAt });
    const releasedRequest = {
      idempotencyKey: 'apply-1',
      fingerprint: 'action-1',
      actions: null,
      fallbackCategoryId: null,
      sentAt: null,
      status: null,
    };

    it.each([
      ['보낸 적이 없다', null, 0, 'none'],
      ['서버가 거절했다', { ...request, status: 'failed' as const }, 0, 'none'],
      ['24시간이 안 됐다', request, DAY_MS - 1, 'resend'],
      ['24시간이 됐다', request, DAY_MS, 'none'],
      ['30일 직전이다', request, 30 * DAY_MS - 1, 'none'],
      ['서버가 키를 잊었다', request, 30 * DAY_MS, 'may-have-applied'],
      ['1.19.0이 키만 남겼다', releasedRequest, 0, 'none'],
      ['1.19.0이 키만 남기고 30일이 지났다', releasedRequest, 30 * DAY_MS, 'may-have-applied'],
    ])('%s', (_case, planApplyRequest, elapsedMs, expected) => {
      // Given
      const note = createSpokenVoiceNote({ createdAt: sentAt, planApplyRequest });

      // When
      const recovery = VoiceNotePolicy.getApplyRecovery(note, after(elapsedMs));

      // Then
      expect(recovery.type).toBe(expected);
    });

    it('1.19.0이 메모 카드와 함께 보냈으면 같은 키로 물을 수 없어 사람에게 묻는다', () => {
      // Given
      const note = createSpokenVoiceNote({
        createdAt: sentAt,
        planApplyRequest: releasedRequest,
        planDraft: createPlanDraftWithActions([createPlannedMemo()]),
      });

      // When
      const recovery = VoiceNotePolicy.getApplyRecovery(note, sentAt);

      // Then
      expect(recovery).toEqual({ type: 'may-have-applied' });
    });
  });

  describe('withPlanApplyRefused', () => {
    it('서버가 거절한 요청은 키를 그대로 둔 채 스스로 다시 보내지 않는다', () => {
      // Given
      const planApplyRequest = createPlanApplyRequest({ status: 'sent' });
      const note = createSpokenVoiceNote({ planApplyRequest });

      // When
      const refused = VoiceNotePolicy.withPlanApplyRefused(note);

      // Then
      expect(refused.planApplyRequest).toEqual({ ...planApplyRequest, status: 'failed' });
      expect(VoiceNotePolicy.getApplyRecovery(refused, planApplyRequest.sentAt)).toEqual({
        type: 'none',
      });
    });

    it('보낸 요청이 없으면 그대로 둔다', () => {
      // Given
      const note = createSpokenVoiceNote({ planApplyRequest: null });

      // When
      const result = VoiceNotePolicy.withPlanApplyRefused(note);

      // Then
      expect(result).toBe(note);
    });
  });

  describe('canDigest', () => {
    it('글자가 있고 아직 정리하지 않았으면 정리할 수 있다', () => {
      // Given
      const note = createSpokenVoiceNote();

      // When
      const result = VoiceNotePolicy.canDigest(note);

      // Then
      expect(result).toBe(true);
    });

    it('공백뿐인 문장만 있으면 정리할 수 없다', () => {
      // Given
      const note = createSpokenVoiceNote({ sentences: [createVoiceNoteSentence({ text: '  ' })] });

      // When
      const result = VoiceNotePolicy.canDigest(note);

      // Then
      expect(result).toBe(false);
    });

    it('이미 정리한 노트는 다시 정리할 수 없다', () => {
      // Given
      const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest() });

      // When
      const result = VoiceNotePolicy.canDigest(note);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('canPlayRecording', () => {
    it('녹음 파일이 없으면 다시 들을 수 없다', () => {
      // Given
      const note = createSpokenVoiceNote({ recordings: [] });

      // When
      const result = VoiceNotePolicy.canPlayRecording(note);

      // Then
      expect(result).toBe(false);
    });

    it('녹음 파일과 길이가 있으면 다시 들을 수 있다', () => {
      // Given
      const note = createSpokenVoiceNote();

      // When
      const result = VoiceNotePolicy.canPlayRecording(note);

      // Then
      expect(result).toBe(true);
    });
  });

  describe('getSound', () => {
    // 만든 때(2026-11-01T00:00Z)에서 30일
    const expiresAt = toInstant('2026-12-01T00:00:00.000Z');
    const beforeExpiry = toInstant('2026-11-30T23:59:59.999Z');

    it.each([
      {
        name: '파일이 있으면',
        recordings: undefined,
        hasFile: true,
        now: expiresAt,
        sound: 'playable',
      },
      {
        name: '조각은 있는데 파일이 없으면',
        recordings: undefined,
        hasFile: false,
        now: expiresAt,
        sound: 'missing',
      },
      {
        name: '기한 전에 지웠으면',
        recordings: [],
        hasFile: false,
        now: beforeExpiry,
        sound: 'missing',
      },
      {
        name: '조각이 없고 기한이 됐으면',
        recordings: [],
        hasFile: false,
        now: expiresAt,
        sound: 'expired',
      },
    ])('$name $sound', ({ recordings, hasFile, now, sound }) => {
      // Given
      const note = createSpokenVoiceNote(recordings == null ? {} : { recordings });

      // When
      const result = VoiceNotePolicy.getSound(note, { hasFile, now });

      // Then
      expect(result).toBe(sound);
    });
  });

  describe('canContinuePastFreeLimit', () => {
    it.each([
      { name: '무료 길이를 채웠으면', durationMs: 180_000, maxSeconds: 1_800, canContinue: true },
      {
        name: '한도에서 1초 안쪽으로 멈췄으면',
        durationMs: 179_000,
        maxSeconds: 1_800,
        canContinue: true,
      },
      {
        name: '한도보다 1초 넘게 일찍 끝냈으면',
        durationMs: 178_999,
        maxSeconds: 1_800,
        canContinue: false,
      },
      { name: '한도가 그대로면', durationMs: 180_000, maxSeconds: 180, canContinue: false },
      {
        name: '길어진 한도까지 다 썼으면',
        durationMs: 1_800_000,
        maxSeconds: 1_800,
        canContinue: false,
      },
      { name: '한도에 끝이 없으면', durationMs: 180_000, maxSeconds: null, canContinue: true },
    ])('$name 이어 녹음할 수 있는지: $canContinue', ({ durationMs, maxSeconds, canContinue }) => {
      // Given
      const note = createSpokenVoiceNote({ durationMs });

      // When
      const result = VoiceNotePolicy.canContinuePastFreeLimit(note, {
        freeMaxSeconds: 180,
        maxSeconds,
      });

      // Then
      expect(result).toBe(canContinue);
    });

    it('정리를 보낸 적이 있으면 글자를 더할 수 없다', () => {
      // Given
      const note = createSpokenVoiceNote({
        durationMs: 180_000,
        digestRequest: { idempotencyKey: 'key-1' },
      });

      // When
      const result = VoiceNotePolicy.canContinuePastFreeLimit(note, {
        freeMaxSeconds: 180,
        maxSeconds: 1_800,
      });

      // Then
      expect(result).toBe(false);
    });
  });

  describe('isTooLongToDigest', () => {
    it.each([
      { name: '한도를 채운 녹음은', durationMs: 180_000, maxSeconds: 180, isTooLong: false },
      { name: '서버가 봐 주는 30초까지는', durationMs: 210_000, maxSeconds: 180, isTooLong: false },
      { name: '30초를 넘으면', durationMs: 210_001, maxSeconds: 180, isTooLong: true },
      { name: '한도에 끝이 없으면', durationMs: 1_800_000, maxSeconds: null, isTooLong: false },
    ])('$name 길어서 정리할 수 없는지: $isTooLong', ({ durationMs, maxSeconds, isTooLong }) => {
      // Given
      const note = createSpokenVoiceNote({ durationMs });

      // When
      const result = VoiceNotePolicy.isTooLongToDigest(note, maxSeconds);

      // Then
      expect(result).toBe(isTooLong);
    });
  });

  describe('findKeyPointAt', () => {
    const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest() });

    it('첫 핵심 포인트 전에는 아무 포인트도 아니다', () => {
      // Given
      const positionMs = 11_999;

      // When
      const keyPoint = VoiceNotePolicy.findKeyPointAt(note, positionMs);

      // Then
      expect(keyPoint).toBeNull();
    });

    it('시작 시각 정각에는 그 포인트로 넘어간다', () => {
      // Given
      const positionMs = 41_000;

      // When
      const keyPoint = VoiceNotePolicy.findKeyPointAt(note, positionMs);

      // Then
      expect(keyPoint?.id).toBe('key-point-2');
    });

    it('다음 포인트 전까지는 직전 포인트로 본다', () => {
      // Given
      const positionMs = 116_999;

      // When
      const keyPoint = VoiceNotePolicy.findKeyPointAt(note, positionMs);

      // Then
      expect(keyPoint?.id).toBe('key-point-2');
    });

    it('순서가 섞여 있어도 가장 가까운 시작 시각을 고른다', () => {
      // Given
      const unordered = createSpokenVoiceNote({
        digest: createVoiceNoteDigest({
          keyPoints: [
            createVoiceNoteKeyPoint({ id: 'late', startMs: 90_000 }),
            createVoiceNoteKeyPoint({ id: 'early', startMs: 10_000 }),
          ],
        }),
      });

      // When
      const keyPoint = VoiceNotePolicy.findKeyPointAt(unordered, 95_000);

      // Then
      expect(keyPoint?.id).toBe('late');
    });

    it('정리 전 노트에는 핵심 포인트가 없다', () => {
      // Given
      const undigested = createSpokenVoiceNote();

      // When
      const keyPoint = VoiceNotePolicy.findKeyPointAt(undigested, 60_000);

      // Then
      expect(keyPoint).toBeNull();
    });
  });

  describe('isRecordingExpired', () => {
    const createdAt = toInstant('2026-11-01T00:00:00.000Z');

    it.each([
      { scenario: '만든 지 30일이 되기 직전', now: '2026-11-30T23:59:59.999Z', expected: false },
      { scenario: '만든 지 30일이 되는 순간', now: '2026-12-01T00:00:00.000Z', expected: true },
      {
        scenario: '시계를 되돌려 지금이 만든 때보다 이르면',
        now: '2026-10-01T00:00:00.000Z',
        expected: false,
      },
    ])('$scenario 소리가 만료됐는지: $expected', ({ now, expected }) => {
      // Given
      const note = createSpokenVoiceNote({ createdAt });

      // When
      const result = VoiceNotePolicy.isRecordingExpired(note, toInstant(now));

      // Then
      expect(result).toBe(expected);
    });

    it('소리를 이미 지운 노트는 아무리 오래돼도 다시 고르지 않는다', () => {
      // Given
      const note = createSpokenVoiceNote({ createdAt, recordings: [] });

      // When
      const result = VoiceNotePolicy.isRecordingExpired(
        note,
        toInstant('2027-11-01T00:00:00.000Z'),
      );

      // Then
      expect(result).toBe(false);
    });
  });

  describe('withDigestResult', () => {
    const emptyPlan = voicePlanSchema.parse({
      planId: 'draft-1',
      source: 'voice-note',
      omittedTodoCount: 0,
      actions: [],
    });

    it('핵심 포인트 시각에 말한 문장에 중요 표시가 있으면 깃발을 옮기고 시각을 모르면 그대로 둔다', () => {
      // Given
      const note = createSpokenVoiceNote({
        sentences: [
          createVoiceNoteSentence({ startMs: 0, endMs: 10_000, isBookmarked: true }),
          createVoiceNoteSentence({ startMs: 10_000, endMs: 20_000 }),
        ],
      });

      // When
      const next = VoiceNotePolicy.withDigestResult(
        note,
        {
          plan: emptyPlan,
          title: '제목',
          summary: '요약',
          keyPoints: [
            { text: '깃발', startMs: 0 },
            { text: '보통', startMs: 10_000 },
            { text: '시각 모름', startMs: null },
          ],
          featureQuota: null,
          isCharged: true,
        },
        createDateKey('2026-11-05'),
      );

      // Then
      expect(next.digest?.keyPoints.map(({ isBookmarked }) => isBookmarked)).toEqual([
        true,
        false,
        false,
      ]);
      expect(next.digest?.keyPoints[2]?.startMs).toBeNull();
      expect(next.digestRequest).toBeNull();
    });

    it('할 일이 하나도 없으면 요약은 남기고 할 일이 없다고 판단한다', () => {
      // Given
      const note = createSpokenVoiceNote();

      // When
      const next = VoiceNotePolicy.withDigestResult(
        note,
        {
          plan: emptyPlan,
          title: '',
          summary: '요약',
          keyPoints: [],
          featureQuota: null,
          isCharged: true,
        },
        createDateKey('2026-11-05'),
      );

      // Then
      expect(VoiceNotePolicy.hasEmptyPlan(next)).toBe(true);
      expect(next.digest?.summary).toBe('요약');
    });
  });

  describe('hasEmptyPlan', () => {
    it('할 일 카드를 읽을 수 없게 된 노트를 할 일이 없었던 노트로 치지 않는다', () => {
      // Given
      const note = {
        ...createSpokenVoiceNote({ digest: createVoiceNoteDigest() }),
        planDraft: null,
      };

      // When
      const result = VoiceNotePolicy.hasEmptyPlan(note);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('getPlanStatus', () => {
    it('이미 추가했으면 카드가 남아 있어도 추가했다고 본다', () => {
      // Given
      const note = createSpokenVoiceNote({
        appliedAt: toInstant('2026-11-05T12:00:00.000Z'),
        planDraft: createPlanDraftWithTodo(),
      });

      // When
      const status = VoiceNotePolicy.getPlanStatus(note, 'Asia/Seoul');

      // Then
      expect(status).toEqual({ status: 'applied' });
    });

    it('정리했는데 카드가 하나도 없으면 할 일이 없다고 본다', () => {
      // Given
      const note = createSpokenVoiceNote({
        digest: createVoiceNoteDigest(),
        planDraft: createPlanDraftWithoutActions(),
      });

      // When
      const status = VoiceNotePolicy.getPlanStatus(note, 'Asia/Seoul');

      // Then
      expect(status).toEqual({ status: 'no-todos' });
    });

    it('카드를 읽지 못했으면 잃었다고 본다', () => {
      // Given
      const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest(), planDraft: null });

      // When
      const status = VoiceNotePolicy.getPlanStatus(note, 'Asia/Seoul');

      // Then
      expect(status).toEqual({ status: 'lost' });
    });

    it('고칠 카드가 있으면 초안을 함께 돌려준다', () => {
      // Given
      const planDraft = createPlanDraftWithTodo();
      const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest(), planDraft });

      // When
      const status = VoiceNotePolicy.getPlanStatus(note, 'Asia/Seoul');

      // Then
      expect(status).toEqual({ status: 'reviewable', planDraft });
    });
  });

  describe('getMarkCount', () => {
    it('중요 표시한 문장만 센다', () => {
      // Given
      const note = createSpokenVoiceNote({ sentences: spokenSentences });

      // When
      const markCount = VoiceNotePolicy.getMarkCount(note);

      // Then
      expect(markCount).toBe(1);
    });
  });

  describe('getSentenceIndexAt', () => {
    it('재생 위치의 문장을 찾고 첫 문장 앞이면 -1이다', () => {
      // Given
      const note = createSpokenVoiceNote({ sentences: spokenSentences });

      // When
      const before = VoiceNotePolicy.getSentenceIndexAt(note, 500);
      const atSecond = VoiceNotePolicy.getSentenceIndexAt(note, 5_000);

      // Then
      expect(before).toBe(-1);
      expect(atSecond).toBe(1);
    });
  });

  describe('findTodoCount', () => {
    it('추가하기 전에는 계획 카드 중 할 일만 센다. 카드가 없으면 0이다', () => {
      // Given
      const withTodo = createSpokenVoiceNote({ planDraft: createPlanDraftWithTodo() });
      const withoutDraft = createSpokenVoiceNote({ planDraft: null });

      // When
      const counted = VoiceNotePolicy.findTodoCount(withTodo);
      const empty = VoiceNotePolicy.findTodoCount(withoutDraft);

      // Then
      expect(counted).toBe(1);
      expect(empty).toBe(0);
    });

    it('추가한 뒤에는 계획 카드가 비어도 추가한 수를 센다', () => {
      // Given
      const planned = createSpokenVoiceNote({ planDraft: createPlanDraftWithTodo() });
      const applied = VoiceNotePolicy.withAppliedAt(
        planned,
        toInstant('2026-11-05T12:00:00.000Z'),
        3,
      );

      // When
      const result = VoiceNotePolicy.findTodoCount(applied);

      // Then
      expect(result).toBe(3);
    });

    it('추가한 수를 남기기 전에 추가한 노트는 수를 모른다', () => {
      // Given
      const note = createSpokenVoiceNote({
        appliedAt: toInstant('2026-11-05T12:00:00.000Z'),
        appliedTodoCount: null,
        planDraft: null,
      });

      // When
      const result = VoiceNotePolicy.findTodoCount(note);

      // Then
      expect(result).toBeNull();
    });
  });

  describe('withAppliedAt', () => {
    it('저장한 시각과 할 일 수를 남기고 검토 초안과 저장 요청을 비운다', () => {
      // Given
      const appliedAt = toInstant('2026-11-05T12:00:00.000Z');
      const note = createSpokenVoiceNote({
        planDraft: createPlanDraftWithTodo(),
        planApplyRequest: createPlanApplyRequest(),
      });

      // When
      const applied = VoiceNotePolicy.withAppliedAt(note, appliedAt, 2);

      // Then
      expect(applied).toMatchObject({
        appliedAt,
        appliedTodoCount: 2,
        planDraft: null,
        planApplyRequest: null,
      });
    });
  });

  describe('canRemoveSound', () => {
    const recordings = [{ fileName: 'draft-1-0.wav', startMs: 0 }];

    it.each([
      {
        name: '글자와 소리가 있으면 소리만 지울 수 있다',
        overrides: { recordings },
        expected: true,
      },
      {
        name: '소리만 있으면 남는 것이 없어 소리만 지울 수 없다',
        overrides: { recordings, sentences: [] },
        expected: false,
      },
      { name: '소리가 없으면 지울 것이 없다', overrides: { recordings: [] }, expected: false },
    ])('$name', ({ overrides, expected }) => {
      // Given
      const note = createSpokenVoiceNote(overrides);

      // When
      const result = VoiceNotePolicy.canRemoveSound(note);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('getRecordingSizeBytes', () => {
    const note = createSpokenVoiceNote({
      recordings: [
        { fileName: 'draft-1-0.wav', startMs: 0 },
        { fileName: 'draft-1-1.wav', startMs: 30_000 },
      ],
    });

    it('노트가 가리키는 녹음 파일 크기만 더한다', () => {
      // Given
      const sizes = { 'draft-1-0.wav': 1_000, 'draft-1-1.wav': 2_500, 'other-0.wav': 9_999 };

      // When
      const totalBytes = VoiceNotePolicy.getRecordingSizeBytes(note, sizes);

      // Then
      expect(totalBytes).toBe(3_500);
    });

    it('크기를 모르는 파일은 0바이트로 센다', () => {
      // Given
      const sizes = { 'draft-1-1.wav': 2_500 };

      // When
      const totalBytes = VoiceNotePolicy.getRecordingSizeBytes(note, sizes);

      // Then
      expect(totalBytes).toBe(2_500);
    });
  });

  describe('toCaptureSeed', () => {
    it('저장된 문장을 확정된 글자로, 저장된 길이를 이미 들은 시간으로 잇는다', () => {
      // Given
      const note = createSpokenVoiceNote({
        durationMs: 90_000,
        sentences: [createVoiceNoteSentence({ text: '앞에서 한 말.' })],
      });

      // When
      const seed = VoiceNotePolicy.toCaptureSeed(note);

      // Then
      expect(seed.transcript).toEqual({ sentences: ['앞에서 한 말.'], interim: '' });
      expect(seed.elapsedMs).toBe(90_000);
    });
  });

  describe('withSentences', () => {
    it('문장과 들은 길이를 함께 바꾸고 원래 노트는 그대로 둔다', () => {
      // Given
      const note = createSpokenVoiceNote();
      const sentences = [
        createVoiceNoteSentence({ text: '첫 문장', startMs: 0, endMs: 2_000 }),
        createVoiceNoteSentence({ text: '둘째 문장', startMs: 2_000, endMs: 5_000 }),
      ];

      // When
      const next = VoiceNotePolicy.withSentences(note, sentences, 5_000);

      // Then
      expect(next.sentences).toEqual(sentences);
      expect(next.sentences).not.toBe(sentences);
      expect(next.durationMs).toBe(5_000);
      expect(note.durationMs).toBe(178_000);
    });
  });

  describe('withRecordings', () => {
    it('녹음 조각 목록을 새 목록으로 바꾼다', () => {
      // Given
      const note = createSpokenVoiceNote();
      const recordings = [
        { fileName: 'draft-1-0.wav', startMs: 0 },
        { fileName: 'draft-1-1.wav', startMs: 60_000 },
      ];

      // When
      const next = VoiceNotePolicy.withRecordings(note, recordings);

      // Then
      expect(next.recordings).toEqual(recordings);
      expect(next.recordings).not.toBe(recordings);
      expect(note.recordings).toHaveLength(1);
    });
  });

  describe('withoutRecordings', () => {
    it('녹음 조각만 비우고 글자는 남긴다', () => {
      // Given
      const note = createSpokenVoiceNote();

      // When
      const next = VoiceNotePolicy.withoutRecordings(note);

      // Then
      expect(next.recordings).toEqual([]);
      expect(next.sentences).toEqual(note.sentences);
    });
  });

  describe('멱등 요청 기록', () => {
    it('카드 저장 요청은 키와 내용 지문을 함께 남기고 null이면 지운다', () => {
      // Given
      const note = createSpokenVoiceNote();
      const planApplyRequest = createPlanApplyRequest();

      // When
      const requested = VoiceNotePolicy.withPlanApplyRequest(note, planApplyRequest);
      const cleared = VoiceNotePolicy.withPlanApplyRequest(requested, null);

      // Then
      expect(requested.planApplyRequest).toEqual(planApplyRequest);
      expect(cleared.planApplyRequest).toBeNull();
    });
  });

  describe('hasText', () => {
    it('글자가 있는 문장이 하나라도 있으면 글자가 있다', () => {
      // Given
      const note = createSpokenVoiceNote({
        sentences: [
          createVoiceNoteSentence({ text: '  ' }),
          createVoiceNoteSentence({ text: '장보기' }),
        ],
      });

      // When
      const result = VoiceNotePolicy.hasText(note);

      // Then
      expect(result).toBe(true);
    });

    it('문장이 공백뿐이면 글자가 없다', () => {
      // Given
      const note = createSpokenVoiceNote({
        sentences: [createVoiceNoteSentence({ text: '' }), createVoiceNoteSentence({ text: ' ' })],
      });

      // When
      const result = VoiceNotePolicy.hasText(note);

      // Then
      expect(result).toBe(false);
    });

    it('문장이 없으면 글자가 없다', () => {
      // Given
      const note = createSpokenVoiceNote({ sentences: [] });

      // When
      const result = VoiceNotePolicy.hasText(note);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('findDigestTitle', () => {
    it('정리 결과의 제목을 돌려준다', () => {
      // Given
      const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest({ title: '주간 회의' }) });

      // When
      const title = VoiceNotePolicy.findDigestTitle(note);

      // Then
      expect(title).toBe('주간 회의');
    });

    it('아직 정리하지 않았으면 null이라 화면이 기본 제목을 쓴다', () => {
      // Given
      const note = createSpokenVoiceNote({ digest: null });

      // When
      const title = VoiceNotePolicy.findDigestTitle(note);

      // Then
      expect(title).toBeNull();
    });

    it('정리 제목이 빈 글자면 null이다', () => {
      // Given
      const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest({ title: '' }) });

      // When
      const title = VoiceNotePolicy.findDigestTitle(note);

      // Then
      expect(title).toBeNull();
    });
  });
});
