import { quickPlanRequestSchema } from '@aido/api/contracts/voice/v1';
import { instantSchema } from '@src/shared/date/instant';
import type { z } from 'zod';

import { voicePlanSourceSchema } from '../domains/voice-plan.model';

// 입력 경로는 앱의 말(quick-voice·quick-text)로 받고 mapper가 계약 값으로 바꾼다
const createQuickPlanInputSchema = quickPlanRequestSchema.pick({ text: true }).extend({
  source: voicePlanSourceSchema.extract(['quick-voice', 'quick-text']),
  /** 말한 순간. 늦게 나누거나 다시 나눠도 "내일"을 말한 날로 읽는다 */
  spokenAt: instantSchema,
});
export type CreateQuickPlanInput = z.infer<typeof createQuickPlanInputSchema>;
