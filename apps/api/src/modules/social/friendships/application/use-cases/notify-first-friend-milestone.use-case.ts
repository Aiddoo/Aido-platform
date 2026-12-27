import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { FriendshipNotifierPort } from "../ports/friendship-notifier.port.js";
import type { FriendshipRepositoryPort } from "../ports/friendship.repository.port.js";

export interface NotifyFirstFriendMilestoneCommand {
  readonly userIds: readonly string[];
  /** 같은 일로 친구 성립 알림을 받는 사람. 콕 인사를 권하는 같은 문구가 두 번 가지 않게 뺀다 */
  readonly followMutualRecipientId: string | null;
}

export interface NotifyFirstFriendMilestoneDependencies {
  readonly friendshipRepository: Pick<FriendshipRepositoryPort, "countMutualFriends">;
  readonly notifier: Pick<FriendshipNotifierPort, "notifyFirstFriendMilestone">;
}

// 친구 관계를 저장한 트랜잭션 안에서 부른다. 알림 작업이 그 변경과 함께 커밋된다
export class NotifyFirstFriendMilestoneUseCase {
  readonly #dependencies: NotifyFirstFriendMilestoneDependencies;

  constructor(dependencies: NotifyFirstFriendMilestoneDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: NotifyFirstFriendMilestoneCommand): Promise<void> {
    const { friendshipRepository, notifier } = this.#dependencies;
    const recipientIds = command.userIds.filter(
      (userId) => userId !== command.followMutualRecipientId,
    );
    for (const userId of recipientIds.map((value) => UserId.reconstitute(value))) {
      const friendCount = await friendshipRepository.countMutualFriends(userId);
      if (friendCount === 1) {
        await notifier.notifyFirstFriendMilestone({ userId });
      }
    }
  }
}
