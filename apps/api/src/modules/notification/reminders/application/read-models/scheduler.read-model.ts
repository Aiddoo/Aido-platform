import type { TimeFormat } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";
import type { TodoDayAgenda } from "../../domain/daily-reminder.domain-service.js";

/** 유저 상태를 정하는 재료. 날수는 이 사용자의 현지 달력으로 센다 */
interface RecipientActivityReadModel {
  readonly id: string;
  readonly lastActiveAt: Temporal.Instant | null;
  readonly createdAt: Temporal.Instant;
  readonly timezone: string;
}

/** 아침 리마인더 수신자. 문구의 시각은 사용자가 고른 12·24시간 표기를 따른다 */
export interface MorningReminderUserReadModel extends RecipientActivityReadModel {
  readonly preference: { readonly locale: string; readonly timeFormat: TimeFormat };
  readonly today: TodoDayAgenda;
  /** 어제가 마지막 날이었는데 끝내지 않은 할 일 수 */
  readonly leftoverCount: number;
}

/** 저녁 리마인더 수신자. 소셜 다이제스트도 이 사용자의 시간대로 예약한다 */
export interface EveningReminderUserReadModel extends RecipientActivityReadModel {
  readonly preference: {
    readonly locale: string;
    readonly timeFormat: TimeFormat;
    readonly currentStreak: number;
    readonly lastCompletedDate: Temporal.PlainDate | null;
  };
  readonly today: TodoDayAgenda;
  readonly tomorrow: TodoDayAgenda;
}

/** 스트릭 위기 판정 수신자 (오늘 투두 완료 상태 + 스트릭 정보) */
export interface UserWithTodosAndStreakReadModel {
  readonly id: string;
  readonly todos: ReadonlyArray<{ readonly completed: boolean }>;
  readonly preference: {
    readonly currentStreak: number;
    readonly lastCompletedDate: Temporal.PlainDate | null;
    readonly locale: string;
  } | null;
}

/** ID만 필요한 수신자 (주간/월간 리포트) */
export interface UserIdReadModel {
  readonly id: string;
}

/** 점심 넛지 대상 */
export interface LunchNudgeUserReadModel extends RecipientActivityReadModel {}

/** Win-back 대상 */
export interface WinbackUserReadModel extends RecipientActivityReadModel {}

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

/** 온보딩 대상이 적은 할 일과 끝낸 할 일 수. 적은 적이 없으면 행이 없다 */
export interface UserTodoProgressReadModel {
  readonly userId: string;
  readonly todoCount: number;
  readonly completedCount: number;
}

export interface WeeklyAchievementRecipientReadModel {
  readonly userId: string;
  /** 마지막으로 쓴 앱 버전. 버전을 보내지 않은 앱만 썼으면 null이다 */
  readonly lastSeenAppVersion: string | null;
}

export interface WeeklyTodoDaysReadModel {
  readonly userId: string;
  readonly totalTodos: number;
  readonly completedTodos: number;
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
export interface WeatherReminderUserReadModel extends RecipientActivityReadModel {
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
export interface WeatherFallbackUserReadModel extends RecipientActivityReadModel {
  readonly preference: { readonly locale: string } | null;
}

export interface ActiveTodoReadModel {
  readonly userId?: string;
  readonly reminderMinutes: readonly number[] | null;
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
