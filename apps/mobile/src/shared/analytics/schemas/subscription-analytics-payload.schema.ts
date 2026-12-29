import type { PlanFeature } from '@aido/api/vocabulary';
import { planTypeSchema } from '@src/shared/domains/plan-type.model';
import { z } from 'zod';

import { analyticsSurfaceSchema } from '../event-vocabulary';

// 서버 카탈로그보다 먼저 집계한 이름이라 서버 기능 키가 바뀌어도 GA 값은 유지한다.
export const PREMIUM_GATE_ANALYTICS_FEATURE = {
  AI_PARSE: 'ai_parse',
  CHEER: 'cheer_limit',
  NUDGE: 'nudge_limit',
  FRIEND: 'friend_limit',
  TODO_CATEGORY: 'category_limit',
  AI_REPORT: 'ai_report',
  AI_SUGGESTION: 'ai_suggestion',
  CUSTOM_REMINDER_TIME: 'reminder_time',
  APP_ICON: 'app_icon',
  VOICE_NOTE: 'voice_note',
  CALENDAR_IMPORT: 'calendar_import',
} as const satisfies Record<PlanFeature, string>;

export const premiumFeatureSchema = z.enum(PREMIUM_GATE_ANALYTICS_FEATURE);
export const purchaseFailedReasonSchema = z.enum([
  'network',
  'server',
  'store_unavailable',
  'store_error',
]);
export const planSelectedSchema = z.strictObject({
  plan_type: planTypeSchema,
  is_trial: z.boolean(),
});
export const premiumGateSchema = z.strictObject({
  feature: premiumFeatureSchema,
  surface: analyticsSurfaceSchema,
});
export const premiumGateShownSchema = premiumGateSchema.extend({
  presentation: z.enum(['sheet', 'toast', 'inline']),
});
export const limitReachedSchema = premiumGateSchema.extend({
  trigger: z.enum(['precheck', 'server']),
});
export const premiumQuickstartSchema = z.strictObject({
  action: z.enum(['voice_note', 'ai_report', 'app_icon']),
});

export type EntitlementGateSurface = z.input<typeof premiumGateSchema>['surface'];
export type PremiumGatePresentation = z.input<typeof premiumGateShownSchema>['presentation'];
export type LimitReachedTrigger = z.input<typeof limitReachedSchema>['trigger'];
export type PremiumQuickstartAction = z.input<typeof premiumQuickstartSchema>['action'];
