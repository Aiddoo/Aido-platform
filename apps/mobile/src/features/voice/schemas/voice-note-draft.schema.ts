import { z } from 'zod';

import type { SavedPlanReviewDraft } from '../domains/plan-review-draft.model';
import { voiceNoteSchema } from '../domains/voice-note.model';
import { savedVoiceNotePlanDraftSchema } from './plan-review-draft.schema';

// 고친 카드를 통째로 읽지 못하면 글자와 요약은 살리고 이 칸만 비워 화면이 알리게 한다
const storedPlanDraftSchema = z.codec(z.unknown(), z.custom<SavedPlanReviewDraft | null>(), {
  decode: (raw) => savedVoiceNotePlanDraftSchema.safeParse(raw).data ?? null,
  encode: (draft) => draft,
});

/** 기기에 남긴 초안 */
export const voiceNoteDraftSchema = voiceNoteSchema.extend({ planDraft: storedPlanDraftSchema });
