import {
  type ApplyAction as ApplyActionDto,
  type ApplyActionPlanRequest,
  type PlannedAction as PlannedActionDto,
  plannedActionSchema,
  type QuickPlanRequest,
  type VoiceNoteDigestRequest,
} from '@aido/api/contracts/voice/v1';
import { ACTION_PLAN_LIMITS, PLANNED_ACTION_TYPES } from '@aido/api/vocabulary';
import { toFeatureQuota } from '@src/features/billing/subscription/apis/entitlement.mapper';
import { toRepeat, toRepeatDto } from '@src/features/planning/todo/apis/todo-repeat.mapper';
import { toTodo } from '@src/features/planning/todo/apis/todo.mapper';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { dateKeySchema } from '@src/shared/date/date-key';
import { chunk } from 'es-toolkit';
import { isMatching, match, P } from 'ts-pattern';

import { getPlannedCategoryId, type PlannedAction } from '../domains/planned-action.model';
import type { VoiceNoteDigestResult } from '../domains/voice-note-digest.model';
import type { VoiceNote } from '../domains/voice-note.model';
import {
  type AppliedPlanResult,
  type QuickPlanResult,
  type VoicePlan,
  type VoicePlanSource,
  voicePlanSchema,
} from '../domains/voice-plan.model';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import type { VoiceNoteDigestInput } from '../schemas/voice-note-digest-request.schema';
import type {
  AppliedPlanEnvelope,
  LenientActionPlan,
  LenientQuickPlanResponse,
  LenientVoiceNoteDigestResponse,
} from '../schemas/voice-plan-response.schema';

function isKnownAction(action: unknown) {
  return isMatching({ type: P.union(...PLANNED_ACTION_TYPES) }, action);
}

function toPlannedAction(dto: PlannedActionDto): PlannedAction {
  return match(dto)
    .returnType<PlannedAction>()
    .with({ type: 'CREATE_TODO' }, (todo) => ({
      type: 'create-todo',
      actionId: todo.key,
      title: todo.title,
      startDate: dateKeySchema.parse(todo.startDate),
      endDate: todo.endDate == null ? null : dateKeySchema.parse(todo.endDate),
      scheduledTime: todo.scheduledTime,
      repeat: todo.repeat == null ? null : toRepeat(todo.repeat),
      visibility: todo.visibility,
      items: todo.items.map(({ title }) => ({ title })),
      categoryId: todo.categoryId,
      duplicateOfTodoId: todo.duplicateOfTodoId,
    }))
    .with({ type: 'CREATE_MEMO' }, (memo) => ({
      type: 'create-memo',
      actionId: memo.key,
      title: memo.title,
      content: memo.content,
    }))
    .exhaustive();
}

export function toVoicePlan(
  planId: string,
  source: VoicePlanSource,
  { actions, omittedTodoCount }: LenientActionPlan,
): VoicePlan {
  const known = actions
    .filter(isKnownAction)
    .map((action) => toPlannedAction(plannedActionSchema.parse(action)));
  return voicePlanSchema.parse({
    planId,
    source,
    actions: known,
    omittedTodoCount,
  });
}

const QUICK_PLAN_SOURCE = {
  'quick-voice': 'VOICE',
  'quick-text': 'TEXT',
} as const satisfies Record<CreateQuickPlanInput['source'], QuickPlanRequest['source']>;

export function toQuickPlanRequest({
  text,
  source,
  spokenAt,
}: CreateQuickPlanInput): QuickPlanRequest {
  return {
    text,
    source: QUICK_PLAN_SOURCE[source],
    spokenAt,
  };
}

export function toQuickPlanResult(
  dto: LenientQuickPlanResponse,
  { planId, source }: { planId: string; source: CreateQuickPlanInput['source'] },
): QuickPlanResult {
  return {
    plan: toVoicePlan(planId, source, dto.plan),
    featureQuota: dto.featureQuota == null ? null : toFeatureQuota(dto.featureQuota),
    isCharged: dto.charged,
  };
}

function toApplyAction(action: PlannedAction, fallbackCategoryId: number): ApplyActionDto {
  return match(action)
    .returnType<ApplyActionDto>()
    .with({ type: 'create-todo' }, (todo) => ({
      type: 'CREATE_TODO',
      key: todo.actionId,
      title: todo.title,
      startDate: todo.startDate,
      endDate: todo.endDate,
      scheduledTime: todo.scheduledTime,
      repeat: todo.repeat == null ? null : toRepeatDto(todo.repeat),
      visibility: todo.visibility,
      items: todo.items,
      categoryId: getPlannedCategoryId(todo.categoryId, fallbackCategoryId),
    }))
    .with({ type: 'create-memo' }, (memo) => ({
      type: 'CREATE_MEMO',
      key: memo.actionId,
      title: memo.title,
      content: memo.content,
    }))
    .exhaustive();
}

const APPLY_SOURCE = {
  'quick-voice': 'QUICK_VOICE',
  'quick-text': 'QUICK_TEXT',
  'voice-note': 'VOICE_NOTE',
} as const satisfies Record<VoicePlanSource, ApplyActionPlanRequest['source']>;

interface ApplyActionPlanInput {
  source: VoicePlanSource;
  actions: readonly PlannedAction[];
  fallbackCategoryId: number;
}

export function toApplyActionPlanRequest({
  source,
  actions,
  fallbackCategoryId,
}: ApplyActionPlanInput): ApplyActionPlanRequest {
  return {
    source: APPLY_SOURCE[source],
    actions: actions.map((action) => toApplyAction(action, fallbackCategoryId)),
  };
}

export function toAppliedPlanResult({ todos, memo }: AppliedPlanEnvelope): AppliedPlanResult {
  return { todos: todos.map(toTodo), hasMemo: memo != null };
}

export function toVoiceNoteDigestInput(note: VoiceNote): VoiceNoteDigestInput {
  const sentences = note.sentences.filter((sentence) => sentence.text.trim() !== '');
  const groupSize = Math.max(
    1,
    Math.ceil(sentences.length / ACTION_PLAN_LIMITS.DIGEST_MAX_SEGMENTS),
  );

  return {
    text: sentences.map((sentence) => sentence.text.trim()).join(' '),
    durationSeconds: Math.round(note.durationMs / SECOND_MS),
    spokenAt: note.createdAt,
    // 화면을 닫아도 서버가 끝까지 정리하고, 끝나면 이 노트를 여는 푸시를 보낸다
    notifyWhenDone: { noteId: note.draftId },
    segments: chunk(sentences, groupSize).map((group) => ({
      startMs: group[0]?.startMs ?? 0,
      text: group.map((sentence) => sentence.text.trim()).join(' '),
      isBookmarked: group.some((sentence) => sentence.isBookmarked),
    })),
  };
}

export function toVoiceNoteDigestRequest({
  text,
  durationSeconds,
  segments,
  spokenAt,
  notifyWhenDone,
}: VoiceNoteDigestInput): VoiceNoteDigestRequest {
  return {
    text,
    durationSeconds,
    segments: segments.map(({ startMs, text: segmentText, isBookmarked }) => ({
      startMs,
      text: segmentText,
      isBookmarked,
    })),
    spokenAt,
    notifyWhenDone: notifyWhenDone == null ? undefined : { noteId: notifyWhenDone.noteId },
  };
}

export function toVoiceNoteDigestResult(
  dto: LenientVoiceNoteDigestResponse,
  planId: string,
): VoiceNoteDigestResult {
  return {
    plan: toVoicePlan(planId, 'voice-note', dto.plan),
    title: dto.title,
    summary: dto.summary,
    keyPoints: dto.keyPoints.map(({ text, startMs }) => ({ text, startMs })),
    featureQuota: dto.featureQuota == null ? null : toFeatureQuota(dto.featureQuota),
    isCharged: dto.charged,
  };
}
