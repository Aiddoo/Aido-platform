import { NOTICE_DEEP_LINK_PATH, type NoticeDeepLinkPath } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import { RECIPIENT_ACTIVITY_MAX_DAYS } from "./recipient-activity.constants.js";

/** 온보딩 알림 발송 대상 day (가입 후 경과일) */
const ONBOARDING_DAYS = [0, 1, 2, 3, 5, 7] as const;
export type OnboardingDay = (typeof ONBOARDING_DAYS)[number];

/** 온보딩 최대 경과일 (DB 조회 범위 제한용) */
export const ONBOARDING_MAX_DAY = RECIPIENT_ACTIVITY_MAX_DAYS.NEW_AFTER_JOINED;

const ONBOARDING_DAY_SET = new Set<number>(ONBOARDING_DAYS);

export function isOnboardingDay(day: number): day is OnboardingDay {
  return ONBOARDING_DAY_SET.has(day);
}

export interface OnboardingProgress {
  readonly todoCount: number;
  readonly completedCount: number;
  readonly hasFriend: boolean;
}

export type OnboardingGuide =
  | { readonly day: 0 | 2 | 3 }
  | { readonly day: 1; readonly hasTodo: boolean }
  | { readonly day: 5 | 7; readonly completedCount: number };

/** 그날 안내할 내용. 이미 한 일을 권하게 되면 null이다 */
export function decideOnboardingGuide(
  day: OnboardingDay,
  { todoCount, completedCount, hasFriend }: OnboardingProgress,
): OnboardingGuide | null {
  return match(day)
    .returnType<OnboardingGuide | null>()
    .with(0, () => (todoCount > 0 ? null : { day: 0 }))
    .with(1, () => (completedCount > 0 ? null : { day: 1, hasTodo: todoCount > 0 }))
    .with(2, () => (hasFriend ? null : { day: 2 }))
    .with(3, () => ({ day: 3 }))
    .with(5, 7, (countedDay) => ({ day: countedDay, completedCount }))
    .exhaustive();
}

/**
 * 온보딩 알림을 탭하면 열 앱 화면. 문구가 권하는 화면을 고른다.
 * 친구(Day 2)·알림 설정(Day 3)·완료 기록(Day 5 완료 1개 이상·Day 7) 외에는 할 일을 적는 피드다.
 * Day 3은 시간을 바로 고르는 리마인더 화면이 프리미엄 전용이라, 누구나 쓰는 알림 설정 첫 화면을 연다.
 */
export function resolveOnboardingDeepLinkPath(guide: OnboardingGuide): NoticeDeepLinkPath {
  return match(guide)
    .with({ day: 0 }, { day: 1 }, () => NOTICE_DEEP_LINK_PATH.FEED)
    .with({ day: 2 }, () => NOTICE_DEEP_LINK_PATH.FRIENDS)
    .with({ day: 3 }, () => NOTICE_DEEP_LINK_PATH.NOTIFICATION_SETTINGS)
    .with({ day: 5 }, ({ completedCount }) =>
      completedCount > 0 ? NOTICE_DEEP_LINK_PATH.ACHIEVEMENTS : NOTICE_DEEP_LINK_PATH.FEED,
    )
    .with({ day: 7 }, () => NOTICE_DEEP_LINK_PATH.ACHIEVEMENTS)
    .exhaustive();
}
