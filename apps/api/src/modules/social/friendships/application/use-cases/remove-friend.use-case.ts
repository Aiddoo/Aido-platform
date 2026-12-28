import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { friendshipNotFound } from "../friendships.errors.js";
import { FriendshipLockKeys } from "../friendships.lock-keys.js";
import { FriendshipLogEvent } from "../friendships.log-events.js";
import type { FriendshipCachePort } from "../ports/friendship-cache.port.js";
import type { FriendshipRepositoryPort } from "../ports/friendship.repository.port.js";

export interface RemoveFriendCommand {
  readonly userId: string;
  readonly targetUserId: string;
}

export interface RemoveFriendDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly friendshipRepository: Pick<
    FriendshipRepositoryPort,
    "findByFollowerAndFollowing" | "deleteBetween"
  >;
  readonly cache: Pick<FriendshipCachePort, "invalidateFriendCounts">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

// 친구면 두 방향을 모두 지우고, 내가 보낸 요청뿐이면 그 요청을 철회한다
export class RemoveFriendUseCase {
  readonly #dependencies: RemoveFriendDependencies;

  constructor(dependencies: RemoveFriendDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: RemoveFriendCommand): Promise<void> {
    const { unitOfWork, mutationLock, friendshipRepository, cache, logger } = this.#dependencies;
    const userId = UserId.reconstitute(command.userId);
    const targetUserId = UserId.reconstitute(command.targetUserId);

    await unitOfWork.run(async () => {
      await mutationLock.acquire(FriendshipLockKeys.relationship(userId, targetUserId));
      const mine = await friendshipRepository.findByFollowerAndFollowing(userId, targetUserId);
      if (mine == null) {
        throw friendshipNotFound(targetUserId);
      }
      await friendshipRepository.deleteBetween(userId, targetUserId);
    });

    await cache.invalidateFriendCounts([userId, targetUserId]);
    logger.log({
      event: FriendshipLogEvent.REMOVED,
      userId: command.userId,
      targetUserId: command.targetUserId,
    });
  }
}
