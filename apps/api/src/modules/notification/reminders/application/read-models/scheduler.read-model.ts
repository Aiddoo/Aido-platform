import type { TimeFormat } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";

export interface ReminderCountUserReadModel {
  readonly id: string;
  readonly preference: { readonly locale: string } | null;
  readonly _count: { readonly todos: number };
}

/** 저녁/스트릭 판정 수신자 (오늘 투두 완료 상태 + 스트릭 정보) */
export interface UserWithTodosAndStreakReadModel {
  readonly id: string;
  readonly todos: ReadonlyArray<{ readonly completed: boolean }>;
  readonly preference: {
    readonly currentStreak: number;
    readonly lastCompletedDate: Temporal.PlainDate | null;
    readonly locale: string;
  } | null;
}

/** 저녁 리마인더 수신자. 소셜 다이제스트를 사용자 시간대마다 예약하려고 시간대를 싣는다 */
export interface EveningReminderUserReadModel extends UserWithTodosAndStreakReadModel {
  readonly timezone: string;
}

/** ID만 필요한 수신자 (점심 넛지·주간/월간 리포트·활성 유저 목록) */
export interface UserIdReadModel {
  readonly id: string;
}

export interface WinbackUserReadModel {
  readonly id: string;
  readonly lastActiveAt: Temporal.Instant | null;
  /** 비활성 일수를 이 사용자의 현지 달력으로 센다 */
  readonly timezone: string;
}

export interface OnboardingCandidateReadModel {
  readonly id: string;
  readonly createdAt: Temporal.Instant;
  /** 가입 뒤 며칠째인지 이 사용자의 현지 달력으로 센다 */
  readonly timezone: string;
}

/** 시간대 묶음의 활성 사용자. 친구가 쉰 날을 이 사용자의 현지 달력으로 센다 */
export interface ActiveUserReadModel {
  readonly id: string;
  readonly timezone: string;
}

export interface UserTodoCountReadModel {
  readonly userId: string;
  readonly count: number;
}

interface FollowRelationUser {
  readonly id: string;
  readonly lastActiveAt: Temporal.Instant | null;
  readonly profile: { readonly name: string | null } | null;
}

/** 넛지 추천용 맞팔 관계 (양방향 상대 정보 포함) */
export interface NudgeSuggestFollowReadModel {
  readonly followerId: string;
  readonly followingId: string;
  readonly follower: FollowRelationUser;
  readonly following: FollowRelationUser;
}

export interface SocialDigestCandidateReadModel {
  readonly id: string;
  readonly todos: ReadonlyArray<{ readonly completed: boolean }>;
}

export interface FollowPairReadModel {
  readonly followerId: string;
  readonly followingId: string;
}

export interface FriendWithTodosReadModel {
  readonly id: string;
  readonly profile: { readonly name: string | null } | null;
  readonly todos: ReadonlyArray<{ readonly completed: boolean }>;
}

/** 날씨 알림 수신자 (위치 있음 — 위치·KMA 격자는 조회 후 필터로 non-null 확정. 해외 위치는 격자가 없다) */
export interface WeatherReminderUserReadModel {
  readonly id: string;
  /** 브리핑 시각·오늘 할 일은 사용자 시간대로 정한다 */
  readonly timezone: string;
  /** 문구의 시각은 사용자가 고른 12·24시간 표기를 따른다 */
  readonly preference: {
    readonly locale: string;
    readonly timeFormat: TimeFormat;
  } | null;
  readonly location: {
    readonly latitude: number;
    readonly longitude: number;
  } | null;
}

/** 날씨 알림과 겹치는지 볼 시각 지정·미완료 할 일 */
export interface WeatherReminderTodoReadModel {
  readonly id: number;
  readonly userId: string;
  readonly title: string;
  readonly scheduledTime: Date;
}

/** 날씨 폴백 수신자 (위치 없음) */
export interface WeatherFallbackUserReadModel {
  readonly id: string;
  readonly preference: { readonly locale: string } | null;
}

export interface ActiveTodoReadModel {
  readonly userId?: string;
  readonly reminderMinutes?: readonly number[] | null;
  readonly id: number;
  readonly title: string;
  /** 반복 회차면 규칙 ID, 단일 할 일이면 null */
  readonly seriesId: string | null;
  readonly startDate: string;
  readonly scheduledLocalTime: string | null;
  /** 종일 할 일은 null이다. 리마인더가 울려야 했던 시각을 여기서 계산한다 */
  readonly scheduledAt: Temporal.Instant | null;
}

export interface SnoozeTodoReadModel {
  readonly ownerId: UserId;
  readonly completed: boolean;
}

/** 다시 알림 버튼을 누른 알림. 단계는 metadata.stage이고 없거나 문자열이 아니면 null이다 */
export interface SnoozeNotificationReadModel {
  readonly recipientId: UserId;
  readonly type: NotificationType;
  readonly todoId: number | null;
  readonly stage: string | null;
  readonly createdAt: Temporal.Instant;
}
