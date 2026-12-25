import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryInviteRedemptionReader } from "#test/doubles/social/in-memory-invite-redemption.reader";
import { InMemoryInviteRedemptionRepository } from "#test/doubles/social/in-memory-invite-redemption.repository";
import { InMemoryInvitedFriendReader } from "#test/doubles/social/in-memory-invited-friend.reader";
import { InMemoryReminderNudgeAvailabilityReader } from "#test/doubles/social/in-memory-reminder-nudge-availability.reader";
import { InMemoryRewardGrantRepository } from "#test/doubles/social/in-memory-reward-grant.repository";
import { StubMutualFriendReader } from "#test/doubles/social/stub-mutual-friend-reader";
import {
  createInviteRedemptionFixture,
  INVITE_REDEMPTION_FIXTURE_EXPIRES_AT,
} from "#test/fixtures/social/invite-redemption.fixture";
import {
  INVITE_FIXTURE_INVITER_ID,
  INVITE_FIXTURE_NOW,
  inviteFixtureInviteeId,
} from "#test/fixtures/social/invite.fixture";

import { GetInvitedFriendsUseCase } from "./get-invited-friends.use-case.js";

const WAITING_ID = inviteFixtureInviteeId(0);
const QUALIFIED_ID = inviteFixtureInviteeId(1);
const QUERY = { inviterId: INVITE_FIXTURE_INVITER_ID, timezone: "Asia/Seoul" };

function setup() {
  const repository = new InMemoryInviteRedemptionRepository([
    createInviteRedemptionFixture({
      id: "c0000000000000000000rdm0b",
      inviteeId: WAITING_ID,
    }),
    createInviteRedemptionFixture({
      id: "c0000000000000000000rdm0a",
      inviteeId: QUALIFIED_ID,
      status: "QUALIFIED",
      qualifiedAt: INVITE_FIXTURE_NOW,
    }),
  ]);
  const mutualFriendReader = new StubMutualFriendReader();
  mutualFriendReader.addMutual(INVITE_FIXTURE_INVITER_ID, WAITING_ID);
  mutualFriendReader.addMutual(INVITE_FIXTURE_INVITER_ID, QUALIFIED_ID);
  const reminderNudgeAvailabilityReader = new InMemoryReminderNudgeAvailabilityReader();
  const useCase = new GetInvitedFriendsUseCase({
    inviteRedemptionReader: new InMemoryInviteRedemptionReader(
      repository,
      new InMemoryRewardGrantRepository(),
    ),
    invitedFriendReader: new InMemoryInvitedFriendReader(repository),
    inviteConfig: { isEnabled: true },
    mutualFriendReader,
    reminderNudgeAvailabilityReader,
    clock: new FixedClock(INVITE_FIXTURE_NOW),
  });
  return { useCase, mutualFriendReader, reminderNudgeAvailabilityReader };
}

describe("GetInvitedFriendsUseCase — 초대한 친구 목록", () => {
  it("사용 시작을 기다리는 친구에게만 저장된 마감을 준다", async () => {
    // Given
    const { useCase } = setup();

    // When
    const page = await useCase.execute(QUERY);

    // Then
    expect(page.items.map(({ userId, expiresAt }) => ({ userId, expiresAt }))).toEqual([
      { userId: WAITING_ID, expiresAt: INVITE_REDEMPTION_FIXTURE_EXPIRES_AT },
      { userId: QUALIFIED_ID, expiresAt: null },
    ]);
  });

  it("리마인드 콕을 보낸 친구는 다시 보낼 수 있는 시각을, 보내지 않은 친구는 보낼 수 있음을 준다", async () => {
    // Given
    const { useCase, reminderNudgeAvailabilityReader } = setup();
    reminderNudgeAvailabilityReader.recordSent(
      INVITE_FIXTURE_INVITER_ID,
      WAITING_ID,
      INVITE_FIXTURE_NOW.subtract({ minutes: 10 }),
    );

    // When
    const page = await useCase.execute(QUERY);

    // Then
    expect(page.items.map((friend) => friend.remindNudgeAvailability)).toEqual([
      { state: "SENT", availableAt: INVITE_FIXTURE_NOW.add({ minutes: 50 }) },
      { state: "AVAILABLE", availableAt: null },
    ]);
  });

  it("친구를 끊거나 차단해 친구가 아니게 되면 목록에는 남지만 콕은 보낼 수 없다", async () => {
    // Given
    const { useCase, mutualFriendReader } = setup();
    mutualFriendReader.removeMutual(INVITE_FIXTURE_INVITER_ID, WAITING_ID);

    // When
    const page = await useCase.execute(QUERY);

    // Then
    expect(page.items.map((friend) => friend.remindNudgeAvailability.state)).toEqual([
      "UNAVAILABLE",
      "AVAILABLE",
    ]);
  });
});
