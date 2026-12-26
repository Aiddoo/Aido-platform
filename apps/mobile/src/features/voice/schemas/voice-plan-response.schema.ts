import {
  actionPlanSchema,
  applyActionPlanResponseSchema,
  plannedActionSchema,
  quickPlanResponseSchema,
  voiceNoteDigestResponseSchema,
} from '@aido/api/contracts/voice/v1';
import { lenientTodoSchema } from '@src/features/planning/todo/schemas/todo-response.schema';
import { z } from 'zod';

// 새 서버의 모르는 행동 타입 하나로 계획 전체를 버리지 않게 느슨하게 받고 아는 타입만 toVoicePlan이 검증한다
const lenientActionPlanSchema = actionPlanSchema.extend({ actions: z.array(z.unknown()) });

const [plannedTodoActionSchema, ...otherActionSchemas] = plannedActionSchema.options;

/** 아는 행동만 검증한다. 모르는 우선순위나 알림 하나로 계획 전체를 버리지 않는다 */
export const lenientPlannedActionSchema = z.discriminatedUnion('type', [
  plannedTodoActionSchema.extend({
    priority: plannedTodoActionSchema.shape.priority.catch('NONE'),
    reminderMinutes: plannedTodoActionSchema.shape.reminderMinutes.catch(null),
  }),
  ...otherActionSchemas,
]);

export const lenientQuickPlanResponseSchema = quickPlanResponseSchema.extend({
  plan: lenientActionPlanSchema,
});

export const lenientVoiceNoteDigestResponseSchema = voiceNoteDigestResponseSchema.extend({
  plan: lenientActionPlanSchema,
});

// 이미 저장한 뒤의 답이라 모르는 반복 하나로 실패로 읽지 않는다. 읽지 못하면 다시 저장을 권하게 된다
export const appliedPlanEnvelopeSchema = applyActionPlanResponseSchema.extend({
  todos: z.array(lenientTodoSchema),
});
export type AppliedPlanEnvelope = z.infer<typeof appliedPlanEnvelopeSchema>;

export type LenientActionPlan = z.infer<typeof lenientActionPlanSchema>;
export type LenientQuickPlanResponse = z.infer<typeof lenientQuickPlanResponseSchema>;
export type LenientVoiceNoteDigestResponse = z.infer<typeof lenientVoiceNoteDigestResponseSchema>;
