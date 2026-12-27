import { ACTION_PLAN_LIMITS, TODO_LIMITS } from '@aido/api/vocabulary';
import {
  EntitlementPolicy,
  type EntitlementSnapshot,
} from '@src/features/billing/subscription/domains/entitlement.model';
import {
  findTitleSchedule,
  type TitleReadingMoment,
} from '@src/features/planning/todo/domains/title-schedule.model';
import { DAY_MS } from '@src/shared/constants/time-units';
import { diffMs, type Instant, instantSchema } from '@src/shared/date/instant';
import { toDateKey, toHHmm } from '@src/shared/date/zoned';
import { z } from 'zod';

import { type PlanRequestKey, planRequestKeySchema } from './plan-request.model';
import {
  createPlanReviewDraft,
  type PlanReviewDraft,
  planReviewDraftSchema,
} from './plan-review-draft.model';
import { createSpokenTodo, plannedActionSchema, type PlannedTodo } from './planned-action.model';
import { speechLocaleSchema } from './voice-note.model';
import type { QuickPlanResult } from './voice-plan.model';
import {
  createVoiceTranscript,
  type QuickPlanKind,
  VoiceTranscriptPolicy,
} from './voice-transcript.model';

/** 말한 지 이만큼 지난 기록은 버린다. 어제 한 말의 "내일"을 오늘 읽지 않는다 */
const QUICK_VOICE_DRAFT_RETENTION_MS = DAY_MS;

/** 보낸 그대로 적는다. 하나라도 달라지면 같은 키가 AI_1318로 거절되고 저장됐는지 알 수 없다 */
const planApplyRequestSchema = planRequestKeySchema.extend({
  actions: z.array(plannedActionSchema).min(1),
  fallbackCategoryId: z.int().positive(),
  sentAt: instantSchema,
  /** 답을 모르면 `sent`, 서버가 거절했으면 `failed` */
  status: z.enum(['sent', 'failed']),
});
export type PlanApplyRequest = z.infer<typeof planApplyRequestSchema>;

/** 말한 뒤 할 일이 될 때까지의 기록. 앱이 꺼져도 말과 키, 이미 차감한 결과를 잃지 않는다 */
export const quickVoiceDraftSchema = z.object({
  text: z.string().min(1),
  locale: speechLocaleSchema,
  spokenAt: instantSchema,
  stage: z.enum(['heard', 'splitting', 'review', 'adding', 'added']),
  planRequest: planRequestKeySchema.nullable(),
  plan: planReviewDraftSchema.nullable(),
  isCharged: z.boolean(),
  applyRequest: planApplyRequestSchema.nullable(),
});
export type QuickVoiceDraft = z.infer<typeof quickVoiceDraftSchema>;

/** `discard`는 버린다, `offer`는 사람이 다시 열 수 있다, `resend-add`는 보낸 저장을 같은 키로 한 번 더 보낸다 */
type QuickVoiceRecovery = 'discard' | 'offer' | 'resend-add';

/**
 * 들은 말로 다음에 할 일 하나. `compose`는 제목 한도를 넘어 입력 창에서 다듬고,
 * `suggest-voice-note`는 AI에 한 번에 보낼 수 있는 길이를 넘었다
 */
export type QuickVoiceNextStep =
  | 'add'
  | 'compose'
  | 'suggest-voice-note'
  | 'ask'
  | 'ask-consent'
  | 'quota-used-up'
  | 'split';

interface QuickVoiceNextStepInput {
  kind: Exclude<QuickPlanKind, 'empty'>;
  /** 받은 적이 없으면 null이다 */
  entitlements: EntitlementSnapshot | null;
  /** 듣기 시작한 뒤에 받은 구독 정보다 */
  isFresh: boolean;
  hasAiConsent: boolean;
  now: Instant;
}

export function createQuickVoiceDraft({
  text,
  locale,
  spokenAt,
}: Pick<QuickVoiceDraft, 'text' | 'locale' | 'spokenAt'>): QuickVoiceDraft {
  return {
    text,
    locale,
    spokenAt,
    stage: 'heard',
    planRequest: null,
    plan: null,
    isCharged: false,
    applyRequest: null,
  };
}

export const QuickVoiceDraftPolicy = {
  // 말이 늘거나 바뀌면 앞 요청의 키와 결과는 이 말의 것이 아니다. 말한 때만 이어 간다
  withText(draft: QuickVoiceDraft, text: string): QuickVoiceDraft {
    return text === draft.text ? draft : createQuickVoiceDraft({ ...draft, text });
  },

  // 여러 개인지를 먼저 본다. 제목 길이를 먼저 보면 긴 말이 모두 입력 창으로 간다
  getNextStep(
    draft: QuickVoiceDraft,
    { kind, entitlements, isFresh, hasAiConsent, now }: QuickVoiceNextStepInput,
  ): QuickVoiceNextStep {
    if (kind === 'single') {
      return this.isTitleLength(draft) ? 'add' : 'compose';
    }
    if (ACTION_PLAN_LIMITS.QUICK_PLAN_TEXT_MAX_LENGTH < draft.text.length) {
      return 'suggest-voice-note';
    }
    if (entitlements == null) {
      return 'ask';
    }
    // 이미 보낸 말은 같은 키로 앞 결과를 받아 차감이 없다. 한도는 서버가 가린다
    const canUseAi = EntitlementPolicy.getAccessDecision(entitlements, 'AI_PARSE', now) === 'allow';
    if (!canUseAi && draft.planRequest == null) {
      return 'quota-used-up';
    }
    // 오래된 구독 정보만 믿고 말없이 차감하지 않는다
    if (!isFresh || !EntitlementPolicy.hasFullAccess(entitlements)) {
      return 'ask';
    }
    return hasAiConsent ? 'split' : 'ask-consent';
  },

  getKind(draft: QuickVoiceDraft, timeZone: string): QuickPlanKind {
    return VoiceTranscriptPolicy.getQuickPlanKind(
      createVoiceTranscript({ sentences: [draft.text] }),
      this.getReadingMoment(draft, timeZone),
    );
  },

  /** 자정을 넘겨 다시 열어도 "내일"은 말한 날의 다음 날이다 */
  getReadingMoment(draft: QuickVoiceDraft, timeZone: string): TitleReadingMoment {
    const todayKey = toDateKey(draft.spokenAt, timeZone);
    return { todayKey, nowTime: toHHmm(draft.spokenAt, timeZone), startDate: todayKey };
  },

  /** 휴대폰이 읽은 대로 적을 할 일 하나. 나누지 않고 그대로 적으면(`isWhole`) 제목에서 날짜를 빼지 않는다 */
  getSpokenTodo(
    draft: QuickVoiceDraft,
    { timeZone, isWhole }: { timeZone: string; isWhole: boolean },
  ): PlannedTodo {
    const moment = this.getReadingMoment(draft, timeZone);
    const schedule = findTitleSchedule(draft.text, { ...moment, ignoredTexts: [] });
    return createSpokenTodo({
      title: isWhole || schedule == null ? draft.text : schedule.title,
      startDate: schedule?.startDate ?? moment.startDate,
      scheduledTime: schedule?.scheduledTime ?? null,
      repeat: schedule?.repeat ?? null,
    });
  },

  /** 말 전체를 할 일 하나의 제목으로 쓸 수 있는지 */
  isTitleLength(draft: QuickVoiceDraft): boolean {
    return draft.text.length <= TODO_LIMITS.TITLE_MAX_LENGTH;
  },

  // 키를 버리면(null) 다음에 새 키로 나눈다
  withPlanRequest(draft: QuickVoiceDraft, planRequest: PlanRequestKey | null): QuickVoiceDraft {
    return { ...draft, stage: planRequest == null ? 'heard' : 'splitting', planRequest };
  },

  // 할 일을 찾지 못한 결과는 고를 것이 없다. 말만 남긴다
  withPlan(
    draft: QuickVoiceDraft,
    { plan, isCharged }: Pick<QuickPlanResult, 'plan' | 'isCharged'>,
  ): QuickVoiceDraft {
    if (plan.actions.length === 0) {
      return this.withPlanRequest(draft, null);
    }
    return {
      ...draft,
      stage: 'review',
      planRequest: null,
      plan: createPlanReviewDraft(plan),
      isCharged,
    };
  },

  /** 고르다 닫아도 고친 카드를 남긴다 */
  withReviewedPlan(draft: QuickVoiceDraft, plan: PlanReviewDraft): QuickVoiceDraft {
    return { ...draft, plan };
  },

  // 저장 요청을 거두면(null) 보내기 전으로 돌아간다. 다음에 켤 때 스스로 다시 보내지 않는다
  withApplyRequest(draft: QuickVoiceDraft, applyRequest: PlanApplyRequest | null): QuickVoiceDraft {
    if (applyRequest != null) {
      return { ...draft, stage: 'adding', applyRequest };
    }
    return { ...draft, stage: draft.plan == null ? 'heard' : 'review', applyRequest };
  },

  /** 저장이 확인됐다. 되돌릴 수 있는 동안만 남겨 둔다 */
  withAdded(draft: QuickVoiceDraft): QuickVoiceDraft {
    return { ...draft, stage: 'added' };
  },

  isPlanRequestedWith(draft: QuickVoiceDraft, idempotencyKey: string): boolean {
    return draft.planRequest?.idempotencyKey === idempotencyKey;
  },

  /** 저장하다 꺼진 것만 같은 키로 한 번 더 보낸다. 나누기는 차감될 수 있어 사람이 눌러야 한다 */
  getRecovery(draft: QuickVoiceDraft, now: Instant): QuickVoiceRecovery {
    if (draft.stage === 'added' || QUICK_VOICE_DRAFT_RETENTION_MS <= diffMs(now, draft.spokenAt)) {
      return 'discard';
    }
    return draft.stage === 'adding' && draft.applyRequest?.status === 'sent'
      ? 'resend-add'
      : 'offer';
  },
};
