import type { EntitlementFeature } from '../domains/feature-quota.model';

const RESUME_LABEL_KEYS = {
  AI_PARSE: 'welcome.resume.aiParse',
  VOICE_NOTE: 'welcome.resume.voiceNote',
  CHEER: 'welcome.resume.cheer',
  NUDGE: 'welcome.resume.nudge',
  FRIEND: 'welcome.resume.friend',
  TODO_CATEGORY: 'welcome.resume.category',
  AI_REPORT: 'welcome.resume.aiReport',
  AI_SUGGESTION: 'welcome.resume.aiSuggestion',
  CUSTOM_REMINDER_TIME: 'welcome.resume.reminderTime',
  APP_ICON: 'welcome.resume.appIcon',
  CALENDAR_IMPORT: 'welcome.resume.calendarImport',
} as const satisfies Record<EntitlementFeature, string>;

/** 결제 뒤 버튼은 이어서 할 일을 말한다. 이을 일이 없으면 확인이다 */
export function getPurchaseResumeLabelKey(feature: EntitlementFeature | null) {
  return feature == null ? ('welcome.done' as const) : RESUME_LABEL_KEYS[feature];
}
