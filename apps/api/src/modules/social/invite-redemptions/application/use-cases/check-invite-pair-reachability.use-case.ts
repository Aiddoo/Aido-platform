import type { MutualFriendReaderPort } from "#api/modules/social/friendships/social-friendships.public";
import type { UserBlockReaderPort } from "#api/modules/social/user-blocks/social-user-blocks.public";

import type { InvitePair } from "../ports/invite-redemption.reader.port.js";

export interface CheckInvitePairReachabilityDependencies {
  readonly mutualFriendReader: Pick<MutualFriendReaderPort, "isMutualFriend">;
  readonly blockReader: Pick<UserBlockReaderPort, "getRelation">;
}

// 친구를 끊었거나 차단한 상대의 소식·이름을 알림으로 다시 꺼내지 않는다
export class CheckInvitePairReachabilityUseCase {
  readonly #dependencies: CheckInvitePairReachabilityDependencies;

  constructor(dependencies: CheckInvitePairReachabilityDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: InvitePair): Promise<boolean> {
    const { inviteeId, inviterId } = query;
    const { mutualFriendReader, blockReader } = this.#dependencies;
    if (!(await mutualFriendReader.isMutualFriend(inviteeId, inviterId))) {
      return false;
    }
    const relation = await blockReader.getRelation(inviteeId, inviterId);
    return !relation.isBlocking && !relation.isBlockedBy;
  }
}
