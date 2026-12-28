import { eq } from "drizzle-orm";

import { InviteRedemptionReaderPort } from "#api/modules/social/invite-redemptions/application/ports/invite-redemption.reader.port";
import { RecordInviteeActivityUseCase } from "#api/modules/social/invite-redemptions/application/use-cases/record-invitee-activity.use-case";
import { RedeemInviteUseCase } from "#api/modules/social/invite-redemptions/application/use-cases/redeem-invite.use-case";
import { SendInviteQualifyReminderUseCase } from "#api/modules/social/invite-redemptions/application/use-cases/send-invite-qualify-reminder.use-case";
import { qualifyReminderExpiresBefore } from "#api/modules/social/invite-redemptions/domain/invite-qualify-reminder.domain-service";
import { InviteConfigPort } from "#api/modules/social/invites/application/ports/invite-config.port";
import { IssueMyInviteUseCase } from "#api/modules/social/invites/application/use-cases/issue-my-invite.use-case";
import { BlockUserUseCase } from "#api/modules/social/user-blocks/application/use-cases/block-user.use-case";
import { inviteActiveDay, inviteRedemption, user } from "#api/platform/database/schema/index";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "../../../e2e/helpers/e2e-app-factory.js";

// 2028-02-28 12:00 KST 수락 → 2028-03-13 12:00 KST 마감
const JOINED_AT = new Date("2028-02-28T03:00:00.000Z");
// 마감 1일 18시간 전, 18:00 KST
const REMINDER_AT = new Date("2028-03-11T09:00:00.000Z");
const REMINDER_INSTANT = instantFromDate(REMINDER_AT);

describe("초대 첫날·사용 시작 알림의 중복 방지 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let redeemInvite: RedeemInviteUseCase;
  let issueMyInvite: IssueMyInviteUseCase;
  let recordActivity: RecordInviteeActivityUseCase;
  let sendReminder: SendInviteQualifyReminderUseCase;
  let reader: InviteRedemptionReaderPort;
  let unitOfWork: UnitOfWorkPort;

  beforeAll(async () => {
    database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 10 }) });
    client = await database.start();
    context = await createE2eApp({
      testDatabase: database,
      customizeBuilder: (builder) =>
        builder.overrideProvider(InviteConfigPort).useValue({ isEnabled: true }),
    });
    redeemInvite = context.module.get(RedeemInviteUseCase);
    issueMyInvite = context.module.get(IssueMyInviteUseCase);
    recordActivity = context.module.get(RecordInviteeActivityUseCase);
    sendReminder = context.module.get(SendInviteQualifyReminderUseCase);
    reader = context.module.get(InviteRedemptionReaderPort);
    unitOfWork = context.module.get(UnitOfWorkPort);
  });

  beforeEach(async () => {
    await context.reset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(JOINED_AT);
  });

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database?.stop();
    }
  });

  async function createUser(userTag: string): Promise<string> {
    const id = createEntityId();
    await client.insert(user).values(
      createUserRowFixture({
        id,
        userTag,
        email: `${userTag.toLowerCase()}@example.test`,
        createdAt: instantFromDate(JOINED_AT),
      }),
    );
    return id;
  }

  async function redeemed(inviterTag: string, inviteeTag: string) {
    const inviterId = await createUser(inviterTag);
    const inviteeId = await createUser(inviteeTag);
    const { code } = await issueMyInvite.execute({ inviterId });
    const result = await redeemInvite.execute({
      inviteeId,
      code,
      installationId: inviteeTag,
      timezone: "Asia/Seoul",
    });
    if (result.outcome !== "REDEEMED") {
      throw new Error("새 사용자 수락이 필요합니다");
    }
    return { inviterId, inviteeId, redemptionId: result.redemptionId };
  }

  async function noticesOf(type: "INVITE_PROGRESS" | "INVITE_QUALIFY_REMINDER") {
    return client.query.notification.findMany({
      columns: { userId: true },
      where: { type },
    });
  }

  it("첫날 할 일 완료가 동시에 두 번 와도 초대한 사람에게 첫날 알림은 한 번만 남는다", async () => {
    // Given
    const { inviterId, inviteeId } = await redeemed("PRGINVTR", "PRGINVTE");

    // When
    await Promise.all([
      recordActivity.execute({ inviteeId, occurredAt: instantFromDate(JOINED_AT) }),
      recordActivity.execute({
        inviteeId,
        occurredAt: Temporal.Instant.from("2028-02-28T04:00:00.000Z"),
      }),
    ]);
    await recordActivity.execute({
      inviteeId,
      occurredAt: Temporal.Instant.from("2028-02-28T05:00:00.000Z"),
    });

    // Then
    expect(await noticesOf("INVITE_PROGRESS")).toEqual([{ userId: inviterId }]);
  });

  it("수락 전에 완료한 일이 나중에 도착해도 첫 활동일과 알림을 앞당기지 않는다", async () => {
    // Given
    const { inviterId, inviteeId } = await redeemed("LATEINVR", "LATEINVE");
    const joinedAt = instantFromDate(JOINED_AT);

    // When
    const before = await recordActivity.execute({
      inviteeId,
      occurredAt: joinedAt.subtract({ hours: 24 }),
    });
    const earlyNotices = await noticesOf("INVITE_PROGRESS");
    const first = await recordActivity.execute({ inviteeId, occurredAt: joinedAt });

    // Then
    expect([before, first]).toEqual([{ status: "skipped" }, { status: "recorded" }]);
    expect(earlyNotices).toEqual([]);
    expect(await noticesOf("INVITE_PROGRESS")).toEqual([{ userId: inviterId }]);
  });

  it("초대 뒤 차단하면 첫 활동은 기록해도 양쪽에 진행·마감 알림을 보내지 않는다", async () => {
    // Given
    const { inviterId, inviteeId, redemptionId } = await redeemed("BLKINVR1", "BLKINVE1");
    await context.module
      .get(BlockUserUseCase)
      .execute({ blockerId: inviteeId, blockedId: inviterId });

    // When
    const first = await recordActivity.execute({
      inviteeId,
      occurredAt: instantFromDate(JOINED_AT),
    });
    vi.setSystemTime(REMINDER_AT);
    const reminder = await sendReminder.execute({ redemptionId, now: REMINDER_INSTANT });

    // Then
    expect(first).toEqual({ status: "recorded" });
    expect(reminder).toEqual({ status: "skipped", reason: "unreachable" });
    expect(await noticesOf("INVITE_PROGRESS")).toEqual([]);
    expect(await noticesOf("INVITE_QUALIFY_REMINDER")).toEqual([]);
    const stored = await client.query.inviteRedemption.findFirst({
      columns: { qualifyReminderSentAt: true },
      where: { id: redemptionId },
    });
    expect(stored?.qualifyReminderSentAt).toBeNull();
  });

  it("배포 전에 이미 첫날이 있던 수락은 둘째 날에도 첫날 알림을 보내지 않는다", async () => {
    // Given
    const { inviteeId, redemptionId } = await redeemed("OLDINVTR", "OLDINVTE");
    await client
      .insert(inviteActiveDay)
      .values({ redemptionId, localDate: Temporal.PlainDate.from("2028-02-28") });

    // When
    await recordActivity.execute({
      inviteeId,
      occurredAt: Temporal.Instant.from("2028-02-29T03:00:00.000Z"),
    });

    // Then
    expect(await noticesOf("INVITE_PROGRESS")).toEqual([]);
  });

  it("마감이 다가온 하루 남은 수락만 후보로 읽고 알림은 작업이 다시 돌아도 한 번만 남긴다", async () => {
    // Given
    const due = await redeemed("DUEINVTR", "DUEINVTE");
    const notStarted = await redeemed("NEWINVTR", "NEWINVTE");
    const ineligible = await redeemed("INEINVTR", "INEINVTE");
    for (const { inviteeId } of [due, ineligible]) {
      await recordActivity.execute({ inviteeId, occurredAt: instantFromDate(JOINED_AT) });
    }
    await client
      .update(inviteRedemption)
      .set({ inviterRewardEligible: false })
      .where(eq(inviteRedemption.id, ineligible.redemptionId));
    vi.setSystemTime(REMINDER_AT);

    // When
    const candidates = await reader.listQualifyReminderCandidates({
      now: REMINDER_INSTANT,
      expiresBefore: qualifyReminderExpiresBefore(REMINDER_INSTANT),
      after: null,
      limit: 10,
    });
    const results = await Promise.all([
      sendReminder.execute({ redemptionId: due.redemptionId, now: REMINDER_INSTANT }),
      sendReminder.execute({ redemptionId: due.redemptionId, now: REMINDER_INSTANT }),
    ]);
    const rerun = await sendReminder.execute({
      redemptionId: due.redemptionId,
      now: REMINDER_INSTANT,
    });

    // Then
    expect(
      candidates.map(({ redemptionId, activeDayCount }) => ({ redemptionId, activeDayCount })),
    ).toEqual(
      expect.arrayContaining([
        { redemptionId: due.redemptionId, activeDayCount: 1 },
        { redemptionId: notStarted.redemptionId, activeDayCount: 0 },
      ]),
    );
    expect(candidates).toHaveLength(2);
    expect(results.map((result) => result.status).sort()).toEqual(["sent", "skipped"]);
    expect(rerun).toEqual({ status: "skipped", reason: "not-due" });
    expect(await noticesOf("INVITE_QUALIFY_REMINDER")).toEqual([{ userId: due.inviteeId }]);
    const stored = await client.query.inviteRedemption.findFirst({
      columns: { qualifyReminderSentAt: true },
      where: { id: due.redemptionId },
    });
    expect(stored?.qualifyReminderSentAt).toEqual(REMINDER_INSTANT);
    const nextRun = await unitOfWork.run(() =>
      reader.listQualifyReminderCandidates({
        now: REMINDER_INSTANT,
        expiresBefore: qualifyReminderExpiresBefore(REMINDER_INSTANT),
        after: null,
        limit: 10,
      }),
    );
    expect(nextRun.map((candidate) => candidate.redemptionId)).toEqual([notStarted.redemptionId]);
  });
});
