import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { UnreadNotificationCountReaderPort } from "../../../notifications/notification-notifications-queries.public.js";
import {
  groupPushBadgeAudiences,
  type PushBadgeCounts,
  type PushBadgeDevice,
} from "../../domain/push-badge.domain-service.js";

interface CountPushBadgesDependencies {
  readonly unreadCounts: Pick<UnreadNotificationCountReaderPort, "countUnreadByUsers">;
}

// 아이콘 배지에 실을 안 읽은 수를 센다. 조회 수는 받는 사람 수가 아니라 섞인 알림함 단계 수다(단건·배치 발송이 같이 쓴다)
export class CountPushBadgesUseCase {
  readonly #dependencies: CountPushBadgesDependencies;

  constructor(dependencies: CountPushBadgesDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(devices: readonly PushBadgeDevice[]): Promise<PushBadgeCounts> {
    const counts = await Promise.all(
      groupPushBadgeAudiences(devices).map(async ({ scope, userIds, types }) => {
        const unreadCounts = await this.#dependencies.unreadCounts.countUnreadByUsers(
          userIds.map((userId) => UserId.reconstitute(userId)),
          types,
        );
        return [scope, unreadCounts] as const;
      }),
    );
    return new Map(counts);
  }
}
