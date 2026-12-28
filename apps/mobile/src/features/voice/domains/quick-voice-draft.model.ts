import { ACTION_PLAN_LIMITS } from '@aido/api/vocabulary';
import {
  EntitlementPolicy,
  type EntitlementSnapshot,
} from '@src/features/billing/subscription/domains/entitlement.model';
import {
  findTitleSchedule,
  type TitleReadingMoment,
} from '@src/features/planning/todo/domains/title-schedule.model';
import { isTodoTitleTooLong } from '@src/features/planning/todo/domains/todo.model';
import { DAY_MS } from '@src/shared/constants/time-units';
import { diffMs, type Instant, instantSchema } from '@src/shared/date/instant';
import { toDateKey, toHHmm } from '@src/shared/date/zoned';
import { match } from 'ts-pattern';
import { z } from 'zod';

import type { AiMiss } from './ai-miss.model';
import { type PlanRequestKey, planRequestKeySchema } from './plan-request.model';
import {
  createPlanReviewDraft,
  type PlanReviewDraft,
  planReviewDraftSchema,
} from './plan-review-draft.model';
import { createSpokenTodo, type PlannedTodo, plannedTodoSchema } from './planned-action.model';
import { speechLocaleSchema } from './voice-note.model';
import type { TodoPlan } from './voice-plan.model';
import {
  createVoiceTranscript,
  type SpokenKind,
  VoiceTranscriptPolicy,
} from './voice-transcript.model';

/** 말한 지 이만큼 지난 기록은 버린다. 어제 한 말의 "내일"을 오늘 읽지 않는다 */
const QUICK_VOICE_DRAFT_RETENTION_MS = DAY_MS;

/** 보낸 그대로 적는다. 하나라도 달라지면 같은 키가 AI_1318로 거절되고 저장됐는지 알 수 없다 */
const planApplyRequestSchema = planRequestKeySchema.extend({
  actions: z.array(plannedTodoSchema).min(1),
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

/** AI에 보내기 전에 정하는 것. `suggest-voice-note`는 한 번에 보낼 수 있는 길이를 넘었다 */
export type QuickVoiceNextStep =
  | 'suggest-voice-note'
  | 'ask-consent'
  | 'split'
  | Extract<AiMiss['cause'], 'quota-used-up' | 'consent-put-off'>;

interface QuickVoiceNextStepInput {
  /** 받은 적이 없으면 null이다 */
  entitlements: EntitlementSnapshot | null;
  /** 듣기 시작한 뒤에 받은 구독 정보다 */
  isFresh: boolean;
  /** 동의 상태를 모르면 `agreed`다. 동의가 없으면 서버가 거절한다 */
  aiConsent: 'agreed' | 'missing' | 'put-off';
  now: Instant;
}

/** AI 없이 이어 가는 길. `add`는 묻지 않고 적고, `ask`는 사람이 고른다 */
export type StepWithoutAi = { type: 'add'; todo: PlannedTodo } | { type: 'ask'; kind: SpokenKind };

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

  // 다 쓴 사람에게 동의를 묻지 않게 횟수를 먼저 본다
  getNextStep(
    draft: QuickVoiceDraft,
    { entitlements, isFresh, aiConsent, now }: QuickVoiceNextStepInput,
  ): QuickVoiceNextStep {
    if (ACTION_PLAN_LIMITS.QUICK_PLAN_TEXT_MAX_LENGTH < draft.text.length) {
      return 'suggest-voice-note';
    }
    // 오래된 구독 정보로는 막지 않고 서버가 가리게 한다. 이미 보낸 말은 같은 키로 앞 결과를 받아 차감이 없다
    const isUsedUp =
      entitlements != null &&
      isFresh &&
      draft.planRequest == null &&
      EntitlementPolicy.getAccessDecision(entitlements, 'AI_PARSE', now) !== 'allow';
    if (isUsedUp) {
      return 'quota-used-up';
    }
    return match(aiConsent)
      .returnType<QuickVoiceNextStep>()
      .with('agreed', () => 'split')
      .with('missing', () => 'ask-consent')
      .with('put-off', () => 'consent-put-off')
      .exhaustive();
  },

  /** AI가 할 일을 주지 못했을 때 갈 곳은 모두 여기서 정한다. 휴대폰이 할 일 하나로 읽을 수 있으면 묻지 않는다 */
  getStepWithoutAi(
    draft: QuickVoiceDraft,
    { miss, timeZone }: { miss: AiMiss; timeZone: string },
  ): StepWithoutAi {
    // AI가 할 일이 아니라고 본 말을 말없이 적지 않는다
    return miss.cause !== 'nothing-found' && this.canReadOnPhone(draft, timeZone)
      ? { type: 'add', todo: this.getSpokenTodo(draft, { timeZone, isWhole: false }) }
      : { type: 'ask', kind: this.getKind(draft, timeZone) };
  },

  /** AI가 답하지 못해도 휴대폰이 할 일 하나로 적을 수 있는 말인지 */
  canReadOnPhone(draft: QuickVoiceDraft, timeZone: string): boolean {
    return this.getKind(draft, timeZone) === 'single' && this.isWithinTodoTitleLimit(draft);
  },

  getKind(draft: QuickVoiceDraft, timeZone: string): SpokenKind {
    return VoiceTranscriptPolicy.getSpokenKind(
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
  isWithinTodoTitleLimit(draft: QuickVoiceDraft): boolean {
    return !isTodoTitleTooLong(draft.text);
  },

  // 키를 버리면(null) 다음에 새 키로 나눈다
  withPlanRequest(draft: QuickVoiceDraft, planRequest: PlanRequestKey | null): QuickVoiceDraft {
    return { ...draft, stage: planRequest == null ? 'heard' : 'splitting', planRequest };
  },

  // 할 일을 찾지 못한 결과는 고를 것이 없다. 말만 남긴다
  withPlan(
    draft: QuickVoiceDraft,
    { plan, isCharged }: { plan: TodoPlan; isCharged: boolean },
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
