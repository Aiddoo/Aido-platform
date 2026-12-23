import type { PlanFlagFeatureKey } from '@aido/api/vocabulary';
import type { DateKey } from '@src/shared/date/date-key';

import type { EntitlementFeature } from '../domains/feature-quota.model';

const GATE_TITLE_KEYS = {
  AI_PARSE: 'gate.aiParseTitle',
  VOICE_NOTE: 'gate.voiceNoteTitle',
  NUDGE: 'gate.nudgeTitle',
  CHEER: 'gate.cheerTitle',
  FRIEND: 'gate.friendTitle',
  TODO_CATEGORY: 'gate.categoryTitle',
  AI_REPORT: 'gate.aiReportTitle',
  AI_SUGGESTION: 'gate.aiSuggestionTitle',
  CUSTOM_REMINDER_TIME: 'gate.reminderTimeTitle',
  APP_ICON: 'gate.appIconTitle',
  CALENDAR_IMPORT: 'gate.calendarImportTitle',
} as const satisfies Record<EntitlementFeature, string>;

const LOCKED_DESCRIPTION_KEYS = {
  AI_REPORT: 'gate.aiReportDescription',
  AI_SUGGESTION: 'gate.aiSuggestionDescription',
  CUSTOM_REMINDER_TIME: 'gate.reminderTimeDescription',
  APP_ICON: 'gate.appIconDescription',
} as const satisfies Record<PlanFlagFeatureKey, string>;

/** 막힌 기능 안내의 제목. 시트·토스트·화면 안 안내가 같은 말을 쓴다 */
export function getGateTitleKey(feature: EntitlementFeature) {
  return GATE_TITLE_KEYS[feature];
}

/** 프리미엄 전용 기능이 무엇을 여는지 */
export function getLockedDescriptionKey(feature: PlanFlagFeatureKey) {
  return LOCKED_DESCRIPTION_KEYS[feature];
}

/** 막힌 순간의 안내 모양. sheet는 화면을 막고, toast는 하던 일을 막지 않는다 */
export type UpsellPresentation = 'sheet' | 'toast';

/** 같은 기능은 하루 한 번만 시트로 막는다. 대안 동작이 있는 안내는 토스트로는 대안을 고를 수 없어 늘 시트다 */
export function getUpsellPresentation(
  dismissedOn: DateKey | null,
  todayKey: DateKey,
  { hasAlternativeAction }: { hasAlternativeAction: boolean },
): UpsellPresentation {
  if (hasAlternativeAction) {
    return 'sheet';
  }
  return dismissedOn === todayKey ? 'toast' : 'sheet';
}
