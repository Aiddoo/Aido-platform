import type { ReorderPosition } from "@aido/api/vocabulary";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  type SortOrderMovePlan,
  planMoveRelativeTo,
  planMoveToEdge,
} from "#api/shared/domain/services/contiguous-sort-order";

import { FriendshipId } from "../../domain/friendship-id.vo.js";
import type { Friendship } from "../../domain/friendship.aggregate.js";
import { reorderFriendNotFound } from "../friendships.errors.js";
import { FriendshipLockKeys } from "../friendships.lock-keys.js";
import { FriendshipLogEvent } from "../friendships.log-events.js";
import type { FriendReaderPort } from "../ports/friend.reader.port.js";
import type { FriendshipRepositoryPort } from "../ports/friendship.repository.port.js";
import type { FriendReadModel } from "../read-models/friend.read-model.js";

export interface ReorderFriendCommand {
  readonly userId: string;
  readonly friendshipId: string;
  readonly position: ReorderPosition;
  // 없으면 맨 앞(before)·맨 뒤(after)로 옮긴다
  readonly targetFriendshipId?: string;
}

export interface ReorderFriendDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly friendshipRepository: Pick<
    FriendshipRepositoryPort,
    "findAcceptedByIdAndFollowerId" | "findMaxFriendSortOrder" | "shiftFriendSortOrders" | "save"
  >;
  readonly friendReader: Pick<FriendReaderPort, "findFriendById">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class ReorderFriendUseCase {
  readonly #dependencies: ReorderFriendDependencies;

  constructor(dependencies: ReorderFriendDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: ReorderFriendCommand): Promise<FriendReadModel> {
    const { unitOfWork, mutationLock, friendshipRepository, friendReader, logger } =
      this.#dependencies;
    const userId = UserId.reconstitute(command.userId);
    const friendshipId = FriendshipId.reconstitute(command.friendshipId);

    const { friend, movedSortOrder } = await unitOfWork.run(async () => {
      await mutationLock.acquire([FriendshipLockKeys.list(userId)]);
      // 옮길 친구가 없으면 기준 친구보다 먼저 거절한다(출시 앱이 받는 오류 우선순위)
      const friendship = await friendshipRepository.findAcceptedByIdAndFollowerId(
        friendshipId,
        userId,
      );
      if (friendship == null) {
        throw reorderFriendNotFound(friendshipId);
      }

      const hasMoved = await this.#move(friendship, userId, command);

      const found = await friendReader.findFriendById(friendshipId);
      if (found == null) {
        throw reorderFriendNotFound(friendshipId);
      }
      return { friend: found, movedSortOrder: hasMoved ? friendship.sortOrder : null };
    });

    if (movedSortOrder != null) {
      logger.log({
        event: FriendshipLogEvent.REORDERED,
        followId: command.friendshipId,
        userId: command.userId,
        sortOrder: movedSortOrder,
      });
    }
    return friend;
  }

  async #move(
    friendship: Friendship,
    userId: UserId,
    command: ReorderFriendCommand,
  ): Promise<boolean> {
    if (command.targetFriendshipId === command.friendshipId) {
      return false;
    }
    const { friendshipRepository, clock } = this.#dependencies;
    const plan = await this.#planMove(friendship, userId, command);
    const now = clock.now();
    await friendshipRepository.shiftFriendSortOrders(userId, plan.shift, now);
    const hasMoved = friendship.moveTo(plan.sortOrder, now);
    if (hasMoved) {
      await friendshipRepository.save(friendship);
    }
    return hasMoved;
  }

  async #planMove(
    friendship: Friendship,
    userId: UserId,
    command: ReorderFriendCommand,
  ): Promise<SortOrderMovePlan> {
    const { friendshipRepository } = this.#dependencies;
    const currentSortOrder = friendship.sortOrder;

    if (command.targetFriendshipId != null) {
      const targetFriendshipId = FriendshipId.reconstitute(command.targetFriendshipId);
      const target = await friendshipRepository.findAcceptedByIdAndFollowerId(
        targetFriendshipId,
        userId,
      );
      if (target == null) {
        throw reorderFriendNotFound(targetFriendshipId);
      }
      return planMoveRelativeTo({
        currentSortOrder,
        targetSortOrder: target.sortOrder,
        position: command.position,
      });
    }

    // 옮길 친구도 목록에 있어 최대 순서는 항상 있다
    const maxSortOrder =
      (await friendshipRepository.findMaxFriendSortOrder(userId)) ?? currentSortOrder;
    return planMoveToEdge({ currentSortOrder, position: command.position, maxSortOrder });
  }
}
