import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { FakeFriendshipCache } from "#test/doubles/social/fake-friendship-cache";
import { InMemoryFriendProfileReader } from "#test/doubles/social/in-memory-friend-profile.reader";
import { InMemoryFriendReader } from "#test/doubles/social/in-memory-friend.reader";
import { InMemoryFriendshipRepository } from "#test/doubles/social/in-memory-friendship.repository";
import { InMemoryReminderNudgeAvailabilityReader } from "#test/doubles/social/in-memory-reminder-nudge-availability.reader";
import {
  createFriendshipFixture,
  createMutualFriendshipFixtures,
  FRIENDSHIP_FIXTURE_OTHER_USER_ID,
  FRIENDSHIP_FIXTURE_USER_ID,
} from "#test/fixtures/social/friendship.fixture";

import { MutualFriendReaderAdapter } from "../../infrastructure/adapters/mutual-friend-reader.adapter.js";
import { GetFriendsUseCase } from "./get-friends.use-case.js";

const ME = FRIENDSHIP_FIXTURE_USER_ID;
// 서울 2026-07-26 09:30, 로스앤젤레스 2026-07-25 17:30
const NOW = Temporal.Instant.from("2026-07-26T00:30:00Z");
const QUERY = { userId: ME, timezone: "Asia/Seoul" };
const FRIENDS = [
  { id: "cfriend000000000000000001", userTag: "ALPHA001" },
  { id: "cfriend000000000000000002", userTag: "BRAVO002" },
  { id: "cfriend000000000000000003", userTag: "ALPHA003" },
] as const;

function setup() {
  const friendshipRepository = new InMemoryFriendshipRepository([
    ...FRIENDS.flatMap((friend, index) =>
      createMutualFriendshipFixtures({ userId: ME, friendId: friend.id, userSortOrder: index }),
    ),
    // 한쪽만 수락한 관계는 친구가 아니다
    createFriendshipFixture({
      followerId: ME,
      followingId: FRIENDSHIP_FIXTURE_OTHER_USER_ID,
      status: "ACCEPTED",
      sortOrder: 9,
    }),
  ]);
  const profileReader = new InMemoryFriendProfileReader();
  for (const friend of [
    ...FRIENDS,
    { id: FRIENDSHIP_FIXTURE_OTHER_USER_ID, userTag: "OTHR0003" },
  ]) {
    profileReader.addUser(friend);
  }
  const reminderNudgeAvailabilityReader = new InMemoryReminderNudgeAvailabilityReader();
  const useCase = new GetFriendsUseCase({
    friendReader: new InMemoryFriendReader(friendshipRepository, profileReader),
    mutualFriendReader: new MutualFriendReaderAdapter(
      friendshipRepository,
      profileReader,
      new FakeFriendshipCache(),
    ),
    reminderNudgeAvailabilityReader,
    clock: new FixedClock(NOW),
  });
  return { useCase, reminderNudgeAvailabilityReader };
}

describe("GetFriendsUseCase — 친구 목록", () => {
  it("맞팔 친구를 순서대로 size만큼 주고 다음 커서와 전체 친구 수를 함께 준다", async () => {
    // Given
    const { useCase } = setup();

    // When
    const first = await useCase.execute({ ...QUERY, size: 2 });
    const next = await useCase.execute({
      ...QUERY,
      size: 2,
      cursor: first.page.pagination.nextCursor ?? undefined,
    });

    // Then
    expect(first.page.items.map((friend) => friend.user.id)).toEqual([
      FRIENDS[0].id,
      FRIENDS[1].id,
    ]);
    expect(first.page.pagination).toMatchObject({ hasNext: true, size: 2 });
    expect(first.totalCount).toBe(3);
    expect(next.page.items.map((friend) => friend.user.id)).toEqual([FRIENDS[2].id]);
    expect(next.page.pagination).toMatchObject({ hasNext: false, nextCursor: null });
  });

  it("태그 검색은 목록만 거르고 전체 친구 수는 그대로 준다", async () => {
    // Given
    const { useCase } = setup();

    // When
    const result = await useCase.execute({ ...QUERY, search: "alpha" });

    // Then
    expect(result.page.items.map((friend) => friend.user.userTag)).toEqual([
      "ALPHA001",
      "ALPHA003",
    ]);
    expect(result.totalCount).toBe(3);
  });

  it("친구마다 오늘 할 일과 내가 보낸 콕으로 리마인드 콕 상태를 준다", async () => {
    // Given
    const { useCase, reminderNudgeAvailabilityReader } = setup();
    reminderNudgeAvailabilityReader.addTodo(FRIENDS[0].id, Temporal.PlainDate.from("2026-07-26"));
    reminderNudgeAvailabilityReader.recordSent(
      ME,
      FRIENDS[1].id,
      NOW.subtract({ minutes: 59, seconds: 59 }),
    );
    reminderNudgeAvailabilityReader.recordSent(FRIENDS[0].id, FRIENDS[2].id, NOW);

    // When
    const result = await useCase.execute(QUERY);

    // Then
    expect(result.page.items.map((friend) => friend.remindNudgeAvailability)).toEqual([
      { state: "UNAVAILABLE", availableAt: null },
      { state: "SENT", availableAt: NOW.add({ seconds: 1 }) },
      { state: "AVAILABLE", availableAt: null },
    ]);
  });

  it("내 시간대의 오늘에 할 일이 없으면 서울 오늘 할 일이 있는 친구에게도 보낼 수 있다", async () => {
    // Given
    const { useCase, reminderNudgeAvailabilityReader } = setup();
    reminderNudgeAvailabilityReader.addTodo(FRIENDS[0].id, Temporal.PlainDate.from("2026-07-26"));

    // When
    const result = await useCase.execute({ ...QUERY, timezone: "America/Los_Angeles" });

    // Then
    expect(result.page.items[0]?.remindNudgeAvailability.state).toBe("AVAILABLE");
  });
});
