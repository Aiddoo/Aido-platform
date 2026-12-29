import { eq } from "drizzle-orm";

import { BroadcastCampaignRepositoryPort } from "#api/modules/operations/broadcast-campaigns/application/ports/broadcast-campaign.repository.port";
import { FanOutBroadcastCampaignUseCase } from "#api/modules/operations/broadcast-campaigns/application/use-cases/fan-out-broadcast-campaign.use-case";
import { BROADCAST_DELIVERY_QUEUE } from "#api/modules/operations/broadcast-campaigns/infrastructure/jobs/broadcast-delivery.queue";
import { user, userPreference } from "#api/platform/database/schema/index";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import type { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { createUserPreferenceRowFixture } from "#test/fixtures/identity/user-preference-row.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createBroadcastCampaignFixture } from "#test/fixtures/operations/broadcast-campaign.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("FanOutBroadcastCampaignUseCase — 수신자 설정 조회 (실제 PostgreSQL)", () => {
  const preferenceSelects: string[] = [];
  const database = new TestDatabase({
    createClient: (url) =>
      createTestClient(url, {}, (statement) => {
        if (/^\s*select\b.*\bfrom\s+"UserPreference"/is.test(statement)) {
          preferenceSelects.push(statement);
        }
      }),
  });
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let queue: InMemoryJobQueue;
  let fanOut: FanOutBroadcastCampaignUseCase;

  beforeAll(async () => {
    client = await database.start();
    context = await createE2eApp({ testDatabase: database });
    queue = context.module.get<typeof JobQueuePort, InMemoryJobQueue>(JobQueuePort);
    fanOut = context.module.get(FanOutBroadcastCampaignUseCase);
  });

  beforeEach(async () => {
    await context.reset();
  });

  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database.stop();
    }
  });

  async function givenScheduledCampaign() {
    const campaign = createBroadcastCampaignFixture({
      localizedContent: { en: { title: "New feature", body: "Check it out." } },
      delivery: { mode: "RECIPIENT_LOCAL_TIME", localTime: "10:00", date: "2099-01-01" },
    });
    await context.module.get(BroadcastCampaignRepositoryPort).acceptByRequestId(campaign);
    return campaign.id;
  }

  it.each([
    [0, 0],
    [1, 1],
    [500, 1],
    [501, 2],
  ])("대상 %i명의 분배에서 설정을 %i회 읽고 대상만 한 번씩 예약한다", async (count, reads) => {
    // Given
    const campaignId = await givenScheduledCampaign();
    const audience = Array.from({ length: count }, (_, index) =>
      createUserRowFixture({ id: `user-${String(index).padStart(4, "0")}` }),
    );
    const lastUser = audience.at(-1);
    if (lastUser != null) {
      await client.insert(user).values(audience);
      await client
        .insert(userPreference)
        .values(
          createUserPreferenceRowFixture({ userId: lastUser.id, timezone: "America/Los_Angeles" }),
        );
    }
    preferenceSelects.length = 0;

    // When
    await fanOut.execute({ campaignId });

    // Then
    expect(preferenceSelects).toHaveLength(reads);
    const scheduled = queue.jobsIn(BROADCAST_DELIVERY_QUEUE).flatMap((job) => {
      const { userIds } = BROADCAST_DELIVERY_QUEUE.payloadSchema.parse(job.payload).data;
      return userIds.map((userId) => ({ userId, startAfter: job.options.startAfter?.toString() }));
    });
    expect(scheduled).toEqual(
      audience.map(({ id }) => ({
        userId: id,
        startAfter: id === lastUser?.id ? "2099-01-01T18:00:00Z" : "2099-01-01T01:00:00Z",
      })),
    );
  });

  it("현지 시각으로 예약한 뒤 언어가 바뀌면 원래 명단에만 새 언어로 보낸다", async () => {
    // Given
    const campaignId = await givenScheduledCampaign();
    const recipient = createUserRowFixture();
    await client.insert(user).values(recipient);
    await client.insert(userPreference).values(
      createUserPreferenceRowFixture({
        userId: recipient.id,
        timezone: "America/Los_Angeles",
        locale: "ko",
      }),
    );
    await fanOut.execute({ campaignId });
    const scheduled = queue.jobsIn(BROADCAST_DELIVERY_QUEUE);
    await client.insert(user).values(createUserRowFixture());
    await client
      .update(userPreference)
      .set({ locale: "en" })
      .where(eq(userPreference.userId, recipient.id));
    preferenceSelects.length = 0;

    // When
    await queue.drain(BROADCAST_DELIVERY_QUEUE);

    // Then
    expect(scheduled.map((job) => job.options.startAfter?.toString())).toEqual([
      "2099-01-01T18:00:00Z",
    ]);
    expect(preferenceSelects).toHaveLength(1);
    expect(
      await client.query.notification.findMany({
        columns: { userId: true, title: true, body: true },
        where: { type: "ADMIN_BROADCAST" },
      }),
    ).toEqual([{ userId: recipient.id, title: "New feature", body: "Check it out." }]);
  });
});
