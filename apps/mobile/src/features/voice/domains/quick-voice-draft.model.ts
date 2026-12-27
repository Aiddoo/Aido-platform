import { DAY_MS } from '@src/shared/constants/time-units';
import { diffMs, type Instant, instantSchema } from '@src/shared/date/instant';
import { z } from 'zod';

import { type PlanRequestKey, planRequestKeySchema } from './plan-request.model';
import {
  createDraftVoicePlan,
  createPlanReviewDraft,
  planReviewDraftSchema,
} from './plan-review-draft.model';
import { plannedActionSchema } from './planned-action.model';
import {
  type CapturedPlan,
  createVoiceCaptureState,
  type VoiceCaptureState,
} from './voice-capture.model';
import { speechLocaleSchema } from './voice-note.model';
import { voicePlanIdSchema } from './voice-plan.model';
import { createVoiceTranscript } from './voice-transcript.model';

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

  // 키를 버리면(null) 다음에 새 키로 나눈다
  withPlanRequest(draft: QuickVoiceDraft, planRequest: PlanRequestKey | null): QuickVoiceDraft {
    return { ...draft, stage: planRequest == null ? 'heard' : 'splitting', planRequest };
  },

  // 할 일을 찾지 못한 결과는 고를 것이 없다. 말만 남긴다
  withPlan(draft: QuickVoiceDraft, { plan, isCharged }: CapturedPlan): QuickVoiceDraft {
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

  withApplyRequest(draft: QuickVoiceDraft, applyRequest: PlanApplyRequest | null): QuickVoiceDraft {
    return { ...draft, stage: applyRequest == null ? 'review' : 'adding', applyRequest };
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

  // 나눈 결과가 있으면 고르는 단계로, 없으면 말을 든 채 나누기를 다시 고르는 단계로 연다
  toCaptureState(draft: QuickVoiceDraft): VoiceCaptureState {
    const heard = {
      ...createVoiceCaptureState(),
      transcript: createVoiceTranscript({ sentences: [draft.text] }),
    };
    if (draft.plan == null) {
      return { ...heard, status: 'failed', reason: 'planning-failed' };
    }
    return {
      ...heard,
      status: 'review',
      isCharged: draft.isCharged,
      plan: createDraftVoicePlan(
        {
          planId: voicePlanIdSchema.parse(draft.spokenAt),
          source: 'quick-voice',
        },
        draft.plan,
      ),
    };
  },
};
