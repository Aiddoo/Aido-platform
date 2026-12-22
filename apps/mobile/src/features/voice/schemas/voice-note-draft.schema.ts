import { z } from 'zod';

import type { PlanReviewDraft } from '../domains/plan-review-draft.model';
import { voiceNoteSchema } from '../domains/voice-note.model';
import { storedPlanReviewDraftSchema } from './plan-review-form.schema';

// 고친 카드를 통째로 읽지 못하면 글자와 요약은 살리고 이 칸만 비워 화면이 알리게 한다
const storedPlanDraftSchema = z.codec(z.unknown(), z.custom<PlanReviewDraft | null>(), {
  decode: (raw) => storedPlanReviewDraftSchema.safeParse(raw).data ?? null,
  encode: (draft) => draft,
});

/** 기기에 남긴 초안 */
export const voiceNoteDraftSchema = voiceNoteSchema.extend({ planDraft: storedPlanDraftSchema });
