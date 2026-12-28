import { ErrorCode } from "@aido/api/errors";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { FakeFriendshipCache } from "#test/doubles/social/fake-friendship-cache";
import { InMemoryFriendProfileReader } from "#test/doubles/social/in-memory-friend-profile.reader";
import { InMemoryFriendshipRepository } from "#test/doubles/social/in-memory-friendship.repository";
import {
  createMutualFriendshipFixtures,
  FRIENDSHIP_FIXTURE_FRIEND_ID,
  FRIENDSHIP_FIXTURE_USER_ID,
} from "#test/fixtures/social/friendship.fixture";

import { MutualFriendReaderAdapter } from "./mutual-friend-reader.adapter.js";

const ME = FRIENDSHIP_FIXTURE_USER_ID;
const FRIEND = FRIENDSHIP_FIXTURE_FRIEND_ID;
const ME_ID = UserId.reconstitute(ME);
const FRIEND_ID = UserId.reconstitute(FRIEND);

function setup() {
  const friendshipRepository = new InMemoryFriendshipRepository();
  const profileReader = new InMemoryFriendProfileReader();
  profileReader.addUser({ id: ME, userTag: "MEME0001", name: "나" });
  profileReader.addUser({ id: FRIEND, userTag: "FRND0002" });
  const cache = new FakeFriendshipCache();
  const reader = new MutualFriendReaderAdapter(friendshipRepository, profileReader, cache);
  return { reader, friendshipRepository };
}

async function befriend(friendshipRepository: InMemoryFriendshipRepository): Promise<void> {
  for (const friendship of createMutualFriendshipFixtures({ userId: ME, friendId: FRIEND })) {
    await friendshipRepository.save(friendship);
  }
}

describe("MutualFriendReaderAdapter — 다른 slice·Context가 보는 친구 판정", () => {
  it("화면용 친구 수가 캐시에 있어도 권한·알림 수신자·한도는 현재 관계를 따른다", async () => {
    // Given
    const { reader, friendshipRepository } = setup();
    await befriend(friendshipRepository);
    await reader.countFriends(ME_ID);
    await reader.getMutualFriendIds(ME_ID);
    await reader.isMutualFriend(ME_ID, FRIEND_ID);

    // When
    await friendshipRepository.deleteBetween(ME_ID, FRIEND_ID);

    // Then
    expect(await reader.countFriends(ME_ID)).toBe(1);
    expect(await reader.countCurrentFriends(ME_ID)).toBe(0);
    expect(await reader.isMutualFriend(FRIEND_ID, ME_ID)).toBe(false);
    expect(await reader.getMutualFriendIds(ME_ID)).toEqual([]);
  });

  it("표시 이름은 프로필 이름, 없으면 Aido ID(userTag)다", async () => {
    // Given
    const { reader } = setup();

    // When
    const names = [
      await reader.getUserDisplayName(ME_ID),
      await reader.getUserDisplayName(FRIEND_ID),
    ];

    // Then
    expect(names).toEqual(["나", "FRND0002"]);
  });

  it("사용자 행이 없으면 userId를 이름으로 쓰지 않고 SYS_0001로 거절한다", async () => {
    // Given
    const { reader } = setup();

    // When
    const reading = reader.getUserDisplayName(UserId.reconstitute("missing"));

    // Then
    await expect(reading).rejects.toMatchObject({
      errorCode: ErrorCode.SYS_0001,
      details: { userId: "missing" },
    });
  });
});
