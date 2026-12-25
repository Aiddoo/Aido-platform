import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 고양이를 새로 만난 사람을 찾을 묶음과 이미 기록을 마친 ISO 주 */
export interface NewCatBadgeCriteria {
  readonly userIds: readonly UserId[];
  readonly year: number;
  readonly week: number;
}

/** 다른 Context(notification)에 여는 새 고양이 배지 조회 문 */
export abstract class NewCatBadgeReaderPort {
  /** userIds 중 그 주의 기록으로 처음 만난 고양이가 있는 사용자 */
  abstract listUserIdsWithNewCatBadge(criteria: NewCatBadgeCriteria): Promise<ReadonlySet<string>>;
}
