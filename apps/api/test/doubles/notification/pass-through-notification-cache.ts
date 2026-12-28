import { NotificationCachePort } from "#api/modules/notification/notifications/application/ports/notification-cache.port";
import type { NotificationInboxScope } from "#api/modules/notification/shared/domain/notification-client-capability.domain-service";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

// 값을 저장하지 않고 매번 factory를 부른다. 어느 범위로 읽고 누구를 비웠는지만 남긴다
export class PassThroughNotificationCache extends NotificationCachePort {
  readonly readScopes: Array<NotificationInboxScope | undefined> = [];
  readonly invalidatedUnreadCountUserIds: string[] = [];
  readonly failUnreadCountInvalidationFor = new Set<string>();

  wrapUnreadCount(
    _userId: UserId,
    factory: () => Promise<number>,
    scope?: NotificationInboxScope,
  ): Promise<number> {
    this.readScopes.push(scope);
    return factory();
  }

  async invalidateUnreadCounts(users: readonly UserId[]): Promise<void> {
    const userIds = users.map((user) => user.value);
    this.invalidatedUnreadCountUserIds.push(...userIds);
    if (userIds.some((userId) => this.failUnreadCountInvalidationFor.has(userId))) {
      throw new Error("synthetic cache failure");
    }
  }
}
