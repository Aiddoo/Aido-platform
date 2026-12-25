import { partition } from 'es-toolkit';

import type { EntitlementFeature } from '../domains/feature-quota.model';

/** 응원(CHEER)은 같은 한도인 콕 찌르기 줄이 함께 보여 준다 */
export type PlanFeature = Exclude<EntitlementFeature, 'CHEER'>;

const PLAN_FEATURE_LABEL_KEYS = {
  AI_PARSE: {
    label: 'planComparison.rows.aiParse.label',
    term: 'planComparison.rows.aiParse.term',
  },
  AI_REPORT: {
    label: 'planComparison.rows.aiReport.label',
    term: 'planComparison.rows.aiReport.term',
  },
  AI_SUGGESTION: {
    label: 'planComparison.rows.aiSuggestion.label',
    term: 'planComparison.rows.aiSuggestion.term',
  },
  VOICE_NOTE: {
    label: 'planComparison.rows.voiceNote.label',
    term: 'planComparison.rows.voiceNote.term',
  },
  FRIEND: { label: 'planComparison.rows.friend.label', term: 'planComparison.rows.friend.term' },
  NUDGE: { label: 'planComparison.rows.nudge.label', term: 'planComparison.rows.nudge.term' },
  TODO_CATEGORY: {
    label: 'planComparison.rows.category.label',
    term: 'planComparison.rows.category.term',
  },
  CUSTOM_REMINDER_TIME: {
    label: 'planComparison.rows.reminderTime.label',
    term: 'planComparison.rows.reminderTime.term',
  },
  APP_ICON: {
    label: 'planComparison.rows.appIcon.label',
    term: 'planComparison.rows.appIcon.term',
  },
  CALENDAR_IMPORT: {
    label: 'planComparison.rows.calendarImport.label',
    term: 'planComparison.rows.calendarImport.term',
  },
} as const satisfies Record<PlanFeature, { label: string; term: string }>;

/** 비교표와 이용 중인 혜택이 같은 기능을 같은 말로 부른다 */
export function getPlanFeatureLabelKeys(feature: PlanFeature) {
  return PLAN_FEATURE_LABEL_KEYS[feature];
}

/** 무료와 숫자로 견주는 줄의 순서. 프리미엄에만 있는 기능은 견줄 숫자가 없어 빠진다 */
const PLAN_LIMIT_FEATURES = [
  'VOICE_NOTE',
  'AI_PARSE',
  'NUDGE',
  'FRIEND',
  'TODO_CATEGORY',
  'CALENDAR_IMPORT',
] as const satisfies readonly PlanFeature[];
type PlanLimitFeature = (typeof PLAN_LIMIT_FEATURES)[number];

/** 막혀서 온 기능의 줄이 맨 위다. 응원에서 막혔으면 같은 한도인 콕 찌르기 줄이다 */
export function getPlanLimitFeatures(
  blockedFeature: EntitlementFeature | null | undefined,
): PlanLimitFeature[] {
  const firstFeature = blockedFeature === 'CHEER' ? 'NUDGE' : blockedFeature;
  const [first, rest] = partition(PLAN_LIMIT_FEATURES, (feature) => feature === firstFeature);
  return [...first, ...rest];
}
