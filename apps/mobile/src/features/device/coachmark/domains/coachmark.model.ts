import { z } from 'zod';

export const coachmarkKindSchema = z.enum([
  'todo-reorder',
  'category-reorder',
  'comment-double-tap',
  'voice-quick-start',
  'voice-note-start',
  'voice-note-mark',
  'voice-key-point',
  'repeat-horizon',
  'ai-consent-renewal',
  'friend-strip',
  'ai-feature-update',
  'todo-import-destination',
  'todo-title-schedule',
]);

export type CoachmarkKind = z.infer<typeof coachmarkKindSchema>;

/** 계정이 안내 하나를 끝낸 기록. 끝낸 시각 원문만 안다 */
const coachmarkSchema = z.object({
  kind: coachmarkKindSchema,
  completedAt: z.string().nullable(),
});
export type Coachmark = z.infer<typeof coachmarkSchema>;

export const CoachmarkPolicy = {
  /** 재정렬·AI 동의 갱신은 보인 순간(claim), 나머지는 쓰거나 닫은 순간(complete)에 끝난다. 1.14.x부터 남긴 시각 원문이라 모양은 보지 않는다 */
  isCompleted(coachmark: Coachmark): boolean {
    return coachmark.completedAt != null;
  },
};
