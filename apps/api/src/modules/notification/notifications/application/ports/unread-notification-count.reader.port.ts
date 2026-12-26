import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";

// 푸시 배지에 실을 받는 사람마다의 안 읽은 수. types는 기기가 보는 종류이고 없으면 모든 종류다. 없는 사람은 결과에 없다.
// 발송 직전에 커밋한 알림까지 세야 해서 커밋 뒤에 비우는 알림함 캐시를 읽지 않는다
export abstract class UnreadNotificationCountReaderPort {
  abstract countUnreadByUsers(
    userIds: readonly UserId[],
    types?: readonly NotificationType[],
  ): Promise<ReadonlyMap<string, number>>;
}
