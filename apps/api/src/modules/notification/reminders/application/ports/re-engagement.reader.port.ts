import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { LastUseRange } from "../../domain/recipient-activity.domain-service.js";
import type {
  FollowPairReadModel,
  FriendWithTodosReadModel,
  NudgeSuggestFollowReadModel,
  ActiveUserReadModel,
  OnboardingCandidateReadModel,
  SocialDigestCandidateReadModel,
  UserTodoProgressReadModel,
  UserWithTodosAndStreakReadModel,
  WinbackUserReadModel,
} from "../read-models/scheduler.read-model.js";

export interface WinbackParams {
  readonly timezones: readonly string[];
  /** 마지막 활동(앱을 연 적이 없으면 가입)이 이 범위인 사람만 읽는다 */
  readonly lastUse: LastUseRange;
}

export interface TodayRangeParams {
  readonly timezones: readonly string[];
  readonly today: Temporal.PlainDate;
  readonly tomorrow: Temporal.PlainDate;
}

export interface SocialDigestCandidateParams extends TodayRangeParams {
  /** 직전 저녁 리마인더를 실제로 받은 사용자만 조회한다. */
  readonly recipientUserIds: readonly UserId[];
}

// Win-back·온보딩·넛지 추천·소셜 다이제스트·스트릭 위기 대상 조회
export abstract class ReEngagementReaderPort {
  abstract listWinbackUsers(
    params: WinbackParams,
    page: RecipientPage,
  ): Promise<WinbackUserReadModel[]>;
  abstract listOnboardingCandidates(
    params: { timezones: readonly string[]; createdSince: Temporal.Instant },
    page: RecipientPage,
  ): Promise<OnboardingCandidateReadModel[]>;
  abstract listTodoProgress(userIds: readonly UserId[]): Promise<UserTodoProgressReadModel[]>;
  abstract listActiveUsersInTimezones(
    timezones: readonly string[],
    page: RecipientPage,
  ): Promise<ActiveUserReadModel[]>;
  /** candidate들의 비활성 맞팔 친구 관계 */
  abstract listNudgeSuggestFollows(params: {
    candidateIds: readonly UserId[];
    activeSince: Temporal.Instant;
    activeUntil: Temporal.Instant;
  }): Promise<NudgeSuggestFollowReadModel[]>;
  /** recipientUserIds 중 오늘 미완료 할 일이 있는 사용자. 부르는 쪽이 ID를 묶음으로 나눈다 */
  abstract listSocialDigestCandidates(
    params: SocialDigestCandidateParams,
  ): Promise<SocialDigestCandidateReadModel[]>;
  abstract listAcceptedFollows(candidateIds: readonly UserId[]): Promise<FollowPairReadModel[]>;
  abstract listFriendsWithTodayTodos(params: {
    friendIds: readonly UserId[];
    today: Temporal.PlainDate;
    tomorrow: Temporal.PlainDate;
  }): Promise<FriendWithTodosReadModel[]>;
  /** 연속 기록 3일 이상이고 오늘 미완료 할 일이 있는 사용자 */
  abstract listStreakAtRiskUsers(
    params: TodayRangeParams,
    page: RecipientPage,
  ): Promise<UserWithTodosAndStreakReadModel[]>;
}
