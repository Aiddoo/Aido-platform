import { voiceNoteDigestResponseSchema } from '@aido/api/contracts/voice/v1';
import type { SpeechCapabilities } from '@src/core/ports/speech-recognizer';
import { createTodoDto } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';
import { defineFixture } from '@src/testing/fixture';

import type { PlannedMemo, PlannedTodo } from '../domains/planned-action.model';
import {
  createQuickVoiceDraft,
  type PlanApplyRequest,
  type QuickVoiceDraft,
} from '../domains/quick-voice-draft.model';
import { voiceCaptureStateSchema, type VoiceCaptureState } from '../domains/voice-capture.model';
import { type TodoPlan, voicePlanIdSchema } from '../domains/voice-plan.model';
import { createVoiceTranscript, voiceTranscriptSchema } from '../domains/voice-transcript.model';

export function createSpeechCapabilities(
  overrides: Partial<SpeechCapabilities> = {},
): SpeechCapabilities {
  return {
    isAvailable: true,
    canRecognizeOnDevice: true,
    canDownloadOnDeviceModel: false,
    canSaveRecording: true,
    canContinue: true,
    ...overrides,
  };
}

export const createTranscript = defineFixture(voiceTranscriptSchema, {
  sentences: [],
  interim: '',
});

type CaptureStateInput = Partial<
  Record<'transcript' | 'elapsedMs' | 'pauseCount' | 'listeningSince' | 'cause' | 'reason', unknown>
> & { status: VoiceCaptureState['status'] };

// 상태마다 필요한 칸이 달라 defineFixture의 얕은 덮어쓰기로는 빠진 칸을 못 잡는다. 호출마다 검증한다
export function createCaptureState(input: CaptureStateInput): VoiceCaptureState {
  return voiceCaptureStateSchema.parse({
    transcript: createVoiceTranscript(),
    elapsedMs: 0,
    pauseCount: 0,
    ...input,
  });
}

/** 말로 메모 정리 응답. 계획 카드가 없는 정리다 */
export const createVoiceNoteDigestDto = defineFixture(voiceNoteDigestResponseSchema, {
  title: '온보딩 회의',
  summary: '요약이에요',
  keyPoints: [{ text: '핵심', startMs: 12_000 }],
  plan: { actions: [], omittedTodoCount: 0 },
  featureQuota: null,
  charged: true,
});

export function createPlannedTodo(overrides: Partial<PlannedTodo> = {}): PlannedTodo {
  return {
    type: 'create-todo',
    actionId: 'a1',
    title: '영양제 먹기',
    startDate: createDateKey('2026-11-05'),
    endDate: null,
    scheduledTime: '08:00',
    repeat: null,
    visibility: null,
    priority: 'NONE',
    reminderMinutes: null,
    items: [],
    categoryId: 1,
    duplicateOfTodoId: null,
    ...overrides,
  };
}

export function createPlannedMemo(): PlannedMemo {
  return { type: 'create-memo', actionId: 'm1', title: '', content: '내용' };
}

/** 고른 계획을 적용한 서버 응답. 제목마다 할 일을 차례 id로 하나씩 만들고 메모는 만들지 않는다 */
export function createAppliedPlanDto(titles: readonly string[]) {
  return {
    todos: titles.map((title, index) => createTodoDto({ id: index + 1, title })),
    memo: null,
  };
}

/** 빠른 말하기로 말한 기록. 기본은 나누기 전이다 */
export function createSpokenDraft(overrides: Partial<QuickVoiceDraft> = {}): QuickVoiceDraft {
  return {
    ...createQuickVoiceDraft({
      text: '내일 장보기',
      locale: 'ko-KR',
      spokenAt: toInstant('2026-11-05T03:00:00.000Z'),
    }),
    ...overrides,
  };
}

/** 할 일 하나를 저장하려고 보낸 요청. 기본은 답을 모르는 채다 */
export function createPlanApplyRequest(
  overrides: Partial<PlanApplyRequest> = {},
): PlanApplyRequest {
  return {
    idempotencyKey: 'apply-1',
    fingerprint: 'action-1',
    actions: [createPlannedTodo()],
    fallbackCategoryId: 1,
    sentAt: toInstant('2026-11-05T03:01:00.000Z'),
    status: 'sent',
    ...overrides,
  };
}

export function createTodoPlan(...actions: PlannedTodo[]): TodoPlan {
  return {
    planId: voicePlanIdSchema.parse('plan-1'),
    source: 'quick-voice',
    actions,
    omittedTodoCount: 0,
  };
}
