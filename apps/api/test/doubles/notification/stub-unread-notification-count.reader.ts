import { UnreadNotificationCountReaderPort } from "#api/modules/notification/notifications/application/ports/unread-notification-count.reader.port";
import type { NotificationType } from "#api/modules/notification/shared/domain/notification-type.constants";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

// 정해 둔 안 읽은 수를 주고 한 번에 몇 사람을 물었는지 남긴다. 새 종류를 못 보는 기기로 물으면 hidden만큼 뺀다
export class StubUnreadNotificationCountReader extends UnreadNotificationCountReaderPort {
  readonly #counts: ReadonlyMap<string, number>;
  readonly #hiddenCount: number;
  readonly requestedUserIds: string[][] = [];

  constructor(counts: Iterable<readonly [string, number]> = [], hiddenCount = 0) {
    super();
    this.#counts = new Map(counts);
    this.#hiddenCount = hiddenCount;
  }

  async countUnreadByUsers(
    users: readonly UserId[],
    types?: readonly NotificationType[],
  ): Promise<ReadonlyMap<string, number>> {
    const userIds = users.map((user) => user.value);
    this.requestedUserIds.push(userIds);
    return new Map(
      userIds.flatMap((userId) => {
        const count = this.#counts.get(userId);
        return count == null
          ? []
          : [[userId, types == null ? count : count - this.#hiddenCount] as const];
      }),
    );
  }
}
