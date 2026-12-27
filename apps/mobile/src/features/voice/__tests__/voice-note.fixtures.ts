import { toInstant } from '@src/shared/date/instant';
import { defineFixture } from '@src/testing/fixture';
import type { z } from 'zod';

import { voiceNoteDigestSchema, voiceNoteKeyPointSchema } from '../domains/voice-note-digest.model';
import {
  type VoiceNote,
  voiceNoteSchema,
  voiceNoteSentenceSchema,
  createVoiceNote,
} from '../domains/voice-note.model';

export const createVoiceNoteSentence = defineFixture(voiceNoteSentenceSchema, {
  text: '이번 주 목표는 온보딩 이탈을 줄이는 거예요.',
  startMs: 12_000,
  endMs: 16_000,
  isBookmarked: false,
  lowConfidenceWords: [],
});

export const createVoiceNoteKeyPoint = defineFixture(voiceNoteKeyPointSchema, {
  id: 'key-point-1',
  text: '목표는 온보딩 이탈 줄이기',
  startMs: 12_000,
  isBookmarked: false,
});

export const createVoiceNoteDigest = defineFixture(voiceNoteDigestSchema, {
  title: '온보딩 개선 주간 회의',
  summary: '온보딩 이탈을 줄이는 게 이번 주 목표예요.',
  keyPoints: [
    createVoiceNoteKeyPoint({ id: 'key-point-1', startMs: 12_000 }),
    createVoiceNoteKeyPoint({ id: 'key-point-2', text: '디자인 시안 2개', startMs: 41_000 }),
    createVoiceNoteKeyPoint({ id: 'key-point-3', text: 'A/B 실험 시작', startMs: 117_000 }),
  ],
});

type VoiceNoteOverrides = Partial<z.input<typeof voiceNoteSchema>>;

// 녹음 파일 이름이 draftId에서 나오고 draftId 문자열에 brand를 붙여야 해 호출마다 검증한다
export function createSpokenVoiceNote({
  draftId = 'draft-1',
  ...overrides
}: VoiceNoteOverrides = {}): VoiceNote {
  return voiceNoteSchema.parse({
    ...createVoiceNote({
      draftId,
      locale: 'ko-KR',
      createdAt: toInstant('2026-11-01T00:00:00.000Z'),
    }),
    durationMs: 178_000,
    sentences: [createVoiceNoteSentence()],
    recordings: [{ fileName: `${draftId}-0.wav`, startMs: 0 }],
    ...overrides,
  });
}

const UNDIGESTED_NOTE_ID = '5b7e0d1c-2f3a-4b8d-9c6e-1a2b3c4d5e6f';
const MEMO_ONLY_NOTE_ID = 'c0d1e2f3-a4b5-4c6d-8e7f-0a1b2c3d4e5f';
const PENDING_NOTE_ID = '3f2c9a4e-8b1d-4c6f-9e2a-5d7b1c0e4f68';
const APPLIED_NOTE_ID = 'a8e1d2c3-4b5f-4a6e-8d7c-9f0b1e2d3c4a';

/**
 * 출시된 앱이 기기에 쓴 말로 메모 초안 원문. 1.15.1(7531d9914)부터 1.19.0(b25f4064c)까지 모양이 같다.
 * 출시 앱이 남긴 계약이라 지금 모델에 맞춰 고치지 않는다. 모양을 바꾸면 이 원문을 읽는 이주를 더한다
 */
export const RELEASED_VOICE_NOTE_DRAFTS = {
  /** 정리를 보냈다가 앱이 꺼진 노트. 키가 남아 있어 다시 정리해도 두 번 차감되지 않는다 */
  undigested: {
    draftId: UNDIGESTED_NOTE_ID,
    locale: 'ko-KR',
    createdAt: '2026-12-02T08:00:00.000Z',
    durationMs: 9_400,
    sentences: [
      {
        text: '모레까지 견적서 보내기',
        startMs: 0,
        endMs: 3_100,
        isBookmarked: false,
        lowConfidenceWords: [],
      },
    ],
    recordings: [{ fileName: `${UNDIGESTED_NOTE_ID}-0.wav`, startMs: 0 }],
    digest: null,
    digestRequest: { idempotencyKey: 'd4e5f6a7-digest' },
    planDraft: null,
    planApplyRequest: null,
    appliedAt: null,
    appliedTodoCount: null,
    memoSaveRequest: null,
    memoSavedAt: null,
  },
  /** 정리했더니 메모 카드만 나온 노트 */
  memoOnly: {
    draftId: MEMO_ONLY_NOTE_ID,
    locale: 'ko-KR',
    createdAt: '2026-12-03T21:15:00.000Z',
    durationMs: 6_200,
    sentences: [
      {
        text: '메모해 줘 와이파이 비밀번호는 공유기 뒷면',
        startMs: 0,
        endMs: 5_800,
        isBookmarked: false,
        lowConfidenceWords: [],
      },
    ],
    recordings: [{ fileName: `${MEMO_ONLY_NOTE_ID}-0.wav`, startMs: 0 }],
    digest: { title: '와이파이', summary: '비밀번호는 공유기 뒷면에 있어요.', keyPoints: [] },
    digestRequest: null,
    planDraft: {
      omittedTodoCount: 0,
      form: {
        actions: [
          {
            type: 'create-memo',
            actionId: 'action-1',
            title: '와이파이',
            content: '비밀번호는 공유기 뒷면',
            isSelected: true,
          },
        ],
      },
    },
    planApplyRequest: null,
    appliedAt: null,
    appliedTodoCount: null,
    memoSaveRequest: null,
    memoSavedAt: null,
  },
  /** 카드를 고쳐 적용과 메모 저장을 보낸 채 앱이 꺼진 노트. 멈췄다 이어 들어 녹음이 두 조각이다 */
  pending: {
    draftId: PENDING_NOTE_ID,
    locale: 'ko-KR',
    createdAt: '2026-11-28T09:12:30.000Z',
    durationMs: 184_250,
    sentences: [
      {
        text: '내일 오전에 분기 보고서 초안 마무리하기',
        startMs: 0,
        endMs: 4_200,
        isBookmarked: true,
        lowConfidenceWords: ['분기'],
      },
      {
        text: '금요일마다 팀 회의 준비',
        startMs: 4_800,
        endMs: 8_100,
        isBookmarked: false,
        lowConfidenceWords: [],
      },
      {
        text: '이건 메모로 남겨 둘게',
        startMs: 120_400,
        endMs: 123_900,
        isBookmarked: false,
        lowConfidenceWords: [],
      },
    ],
    recordings: [
      { fileName: `${PENDING_NOTE_ID}-0.wav`, startMs: 0 },
      { fileName: `${PENDING_NOTE_ID}-1.wav`, startMs: 120_000 },
    ],
    digest: {
      title: '보고서와 회의 준비',
      summary: '내일 보고서 초안을 끝내고 금요일마다 팀 회의를 준비해요.',
      keyPoints: [
        { id: 'kp-1', text: '분기 보고서 초안 마무리', startMs: 0, isBookmarked: true },
        { id: 'kp-2', text: '팀 회의 준비', startMs: null, isBookmarked: false },
      ],
    },
    digestRequest: { idempotencyKey: 'c1d2e3f4-digest' },
    planDraft: {
      omittedTodoCount: 1,
      form: {
        actions: [
          {
            type: 'create-todo',
            actionId: 'action-1',
            title: '분기 보고서 초안 마무리',
            startDate: '2026-11-29',
            endDate: null,
            scheduledTime: '10:00',
            repeat: null,
            visibility: 'PRIVATE',
            items: [{ title: '표 정리' }],
            categoryId: 3,
            duplicateOfTodoId: null,
            isSelected: true,
          },
          {
            type: 'create-todo',
            actionId: 'action-2',
            title: '팀 회의 준비',
            startDate: '2026-12-04',
            endDate: null,
            scheduledTime: null,
            repeat: {
              frequency: 'WEEKLY',
              interval: 1,
              weekdays: ['FRI'],
              end: { type: 'COUNT', count: 10 },
            },
            visibility: null,
            priority: 'NONE',
            reminderMinutes: null,
            items: [],
            categoryId: null,
            duplicateOfTodoId: 42,
            isSelected: false,
          },
          {
            type: 'create-memo',
            actionId: 'action-3',
            title: '메모',
            content: '이건 메모로 남겨 둘게',
            isSelected: true,
          },
        ],
      },
    },
    planApplyRequest: { idempotencyKey: 'c1d2e3f4-apply', fingerprint: 'action-1|action-3' },
    appliedAt: null,
    appliedTodoCount: null,
    memoSaveRequest: { idempotencyKey: 'c1d2e3f4-memo' },
    memoSavedAt: null,
  },
  /** 할 일을 적용하고 메모로도 저장한 영어 노트. 적용하면 카드와 적용 요청은 지운다 */
  applied: {
    draftId: APPLIED_NOTE_ID,
    locale: 'en-US',
    createdAt: '2026-11-30T22:40:00.000Z',
    durationMs: 61_000,
    sentences: [
      {
        text: 'Call the dentist on Monday',
        startMs: 0,
        endMs: 2_600,
        isBookmarked: false,
        lowConfidenceWords: ['dentist'],
      },
    ],
    recordings: [{ fileName: `${APPLIED_NOTE_ID}-0.wav`, startMs: 0 }],
    digest: {
      title: 'Dentist',
      summary: 'Call the dentist on Monday.',
      keyPoints: [{ id: 'kp-1', text: 'Call the dentist', startMs: 0, isBookmarked: false }],
    },
    digestRequest: null,
    planDraft: null,
    planApplyRequest: null,
    appliedAt: '2026-11-30T22:45:12.000Z',
    appliedTodoCount: 1,
    memoSaveRequest: null,
    memoSavedAt: '2026-11-30T22:46:03.000Z',
  },
} as const;
