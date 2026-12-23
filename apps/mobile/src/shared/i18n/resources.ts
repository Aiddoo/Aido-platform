import type { SupportedLocale } from '@aido/api/vocabulary';

import enAchievement from './locales/en/achievement.json';
import enAi from './locales/en/ai.json';
import enAppIcon from './locales/en/app-icon.json';
import enAppVersion from './locales/en/app-version.json';
import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import enFriend from './locales/en/friend.json';
import enInquiry from './locales/en/inquiry.json';
import enInvite from './locales/en/invite.json';
import enMemo from './locales/en/memo.json';
import enModeration from './locales/en/moderation.json';
import enNotification from './locales/en/notification.json';
import enSettings from './locales/en/settings.json';
import enSubscription from './locales/en/subscription.json';
import enTodoComment from './locales/en/todo-comment.json';
import enTodoImport from './locales/en/todo-import.json';
import enTodoSearch from './locales/en/todo-search.json';
import enTodo from './locales/en/todo.json';
import enUser from './locales/en/user.json';
import enValidation from './locales/en/validation.json';
import enVoiceNote from './locales/en/voice-note.json';
import enVoicePlan from './locales/en/voice-plan.json';
import enVoice from './locales/en/voice.json';
import enWeather from './locales/en/weather.json';
import enWhatsNew from './locales/en/whats-new.json';
import enWidget from './locales/en/widget.json';
import koAchievement from './locales/ko/achievement.json';
import koAi from './locales/ko/ai.json';
import koAppIcon from './locales/ko/app-icon.json';
import koAppVersion from './locales/ko/app-version.json';
import koAuth from './locales/ko/auth.json';
import koCommon from './locales/ko/common.json';
import koErrors from './locales/ko/errors.json';
import koFriend from './locales/ko/friend.json';
import koInquiry from './locales/ko/inquiry.json';
import koInvite from './locales/ko/invite.json';
import koMemo from './locales/ko/memo.json';
import koModeration from './locales/ko/moderation.json';
import koNotification from './locales/ko/notification.json';
import koSettings from './locales/ko/settings.json';
import koSubscription from './locales/ko/subscription.json';
import koTodoComment from './locales/ko/todo-comment.json';
import koTodoImport from './locales/ko/todo-import.json';
import koTodoSearch from './locales/ko/todo-search.json';
import koTodo from './locales/ko/todo.json';
import koUser from './locales/ko/user.json';
import koValidation from './locales/ko/validation.json';
import koVoiceNote from './locales/ko/voice-note.json';
import koVoicePlan from './locales/ko/voice-plan.json';
import koVoice from './locales/ko/voice.json';
import koWeather from './locales/ko/weather.json';
import koWhatsNew from './locales/ko/whats-new.json';
import koWidget from './locales/ko/widget.json';

// ko 카탈로그가 원문(소스 오브 트루스) — i18next.d.ts의 타입 소스로 사용된다
export const resources = {
  ko: {
    common: koCommon,
    errors: koErrors,
    validation: koValidation,
    settings: koSettings,
    todo: koTodo,
    todoComment: koTodoComment,
    todoImport: koTodoImport,
    todoSearch: koTodoSearch,
    auth: koAuth,
    memo: koMemo,
    voicePlan: koVoicePlan,
    moderation: koModeration,
    friend: koFriend,
    invite: koInvite,
    notification: koNotification,
    user: koUser,
    subscription: koSubscription,
    ai: koAi,
    achievement: koAchievement,
    inquiry: koInquiry,
    weather: koWeather,
    appIcon: koAppIcon,
    appVersion: koAppVersion,
    widget: koWidget,
    whatsNew: koWhatsNew,
    voice: koVoice,
    voiceNote: koVoiceNote,
  },
  en: {
    common: enCommon,
    errors: enErrors,
    validation: enValidation,
    settings: enSettings,
    todo: enTodo,
    todoComment: enTodoComment,
    todoImport: enTodoImport,
    todoSearch: enTodoSearch,
    auth: enAuth,
    memo: enMemo,
    voicePlan: enVoicePlan,
    moderation: enModeration,
    friend: enFriend,
    invite: enInvite,
    notification: enNotification,
    user: enUser,
    subscription: enSubscription,
    ai: enAi,
    achievement: enAchievement,
    inquiry: enInquiry,
    weather: enWeather,
    appIcon: enAppIcon,
    appVersion: enAppVersion,
    widget: enWidget,
    whatsNew: enWhatsNew,
    voice: enVoice,
    voiceNote: enVoiceNote,
  },
} as const satisfies Record<SupportedLocale, object>;

export type Namespace = keyof (typeof resources)['ko'];
