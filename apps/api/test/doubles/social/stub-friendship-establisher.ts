import type { EstablishFriendshipInput } from "#api/modules/social/friendships/application/ports/friendship-establisher.port";
import {
  FriendshipEstablisherPort,
  type FriendshipEstablishment,
} from "#api/modules/social/friendships/social-friendships.public";

import type { StubMutualFriendReader } from "./stub-mutual-friend-reader.js";
export class StubFriendshipEstablisher extends FriendshipEstablisherPort {
  readonly requests: EstablishFriendshipInput[] = [];
  result: FriendshipEstablishment = "FRIENDS";

  readonly #mutualFriendReader: StubMutualFriendReader;

  constructor(mutualFriendReader: StubMutualFriendReader) {
    super();
    this.#mutualFriendReader = mutualFriendReader;
  }

  async establish(input: EstablishFriendshipInput): Promise<FriendshipEstablishment> {
    this.requests.push(input);
    if (this.result === "FRIENDS") {
      this.#mutualFriendReader.addMutual(input.requesterId.value, input.targetUserId.value);
    }
    return this.result;
  }
}
