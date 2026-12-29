import { MUTATION_KEY_PREFIX } from "#api/shared/application/ports/mutation-lock.port";

import type { NotificationMilestone } from "../../shared/domain/notification-milestone.constants.js";
import type { NotificationType } from "../../shared/domain/notification-type.constants.js";
import type { SocialNotificationEvent } from "../domain/notification-deduplication.domain-service.js";

// 문자열을 바꾸면 배포가 겹치는 동안 이전 버전과 다른 잠금을 잡으므로 바이트 단위로 유지한다
export const NotificationLockKeys = {
  recentNotification: (
    userId: string,
    type: NotificationType,
    friendId?: string | null,
  ): string => {
    const key = `${MUTATION_KEY_PREFIX}:notification:dedup:${userId}:${type}`;
    return friendId == null ? key : `${key}:friendId:${friendId}`;
  },
  socialEvent: (userId: string, event: SocialNotificationEvent): string =>
    `${MUTATION_KEY_PREFIX}:notification:event:${userId}:${event.source}:${event.id.value}`,
  milestone: (userId: string, milestone: NotificationMilestone): string =>
    `${MUTATION_KEY_PREFIX}:notification:milestone:${userId}:${milestone}`,
} as const;
