import { z } from 'zod';

// 이벤트 파라미터 source(온 UI)·surface(안내가 뜬 자리)의 값은 여기서만 선언한다. GA 대시보드가 보는 값이라 철자를 바꾸지 않고 더하기만 한다

const ANALYTICS_SOURCES = [
  'ai',
  'auto',
  'app_scheme',
  'code_entry',
  'completion_sheet',
  'feed',
  'feed_card',
  'feed_reentry',
  'install_referrer',
  'invite_welcome',
  'kakao',
  'login',
  'manual',
  'mypage',
  'onboarding',
  'paywall',
  'push_action',
  'quick_text',
  'quick_voice',
  'report_preview',
  'settings',
  'sign_up',
  'suggestions_screen',
  'todo_time',
  'universal_link',
  'voice_note',
] as const;

const ANALYTICS_SURFACES = [
  'add_todo_sheet',
  'app_icon_settings',
  'category_create',
  'feed_voice',
  'friend_request',
  'notification_center',
  'poke_banner',
  'reminder_settings',
  'report_detail',
  'report_list',
  'report_sample',
  'suggestions',
  'todo_import',
  'todo_nudge',
  'voice_note',
] as const;

// view_tab_changed.view. 기능의 보기 스키마(z.enum) 값이고 ViewTabs는 이 목록 안의 스키마만 받는다
const ANALYTICS_VIEW_TABS = [
  'ALL',
  'NOTICE',
  'SOCIAL',
  'TODO',
  'MONTHLY',
  'WEEKLY',
  'all',
  'waiting',
  'edit',
  'reorder',
  'friends',
  'receiver',
  'sender',
  'received',
  'sent',
  'summary',
  'todos',
  'transcript',
] as const;

export const analyticsSourceSchema = z.enum(ANALYTICS_SOURCES);
export const analyticsSurfaceSchema = z.enum(ANALYTICS_SURFACES);
export const analyticsViewTabSchema = z.enum(ANALYTICS_VIEW_TABS);

export type AnalyticsViewTab = z.infer<typeof analyticsViewTabSchema>;

export const suggestionActionSourceSchema = analyticsSourceSchema.extract([
  'suggestions_screen',
  'report_preview',
]);
export const whatsNewSourceSchema = analyticsSourceSchema.extract([
  'auto',
  'feed_reentry',
  'mypage',
]);
