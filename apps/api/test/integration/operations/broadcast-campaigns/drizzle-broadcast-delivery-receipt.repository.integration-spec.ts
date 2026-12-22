import { BroadcastCampaignId } from "#api/modules/operations/broadcast-campaigns/domain/broadcast-campaign-id.vo";
import { DrizzleBroadcastCampaignRepository } from "#api/modules/operations/broadcast-campaigns/infrastructure/persistence/drizzle-broadcast-campaign.repository";
import { DrizzleBroadcastDeliveryReceiptRepository } from "#api/modules/operations/broadcast-campaigns/infrastructure/persistence/drizzle-broadcast-delivery-receipt.repository";
import { describeBroadcastDeliveryReceiptRepositoryContract } from "#test/contracts/operations/broadcast-delivery-receipt-repository.contract";
import {
  BROADCAST_FIXTURE_CAMPAIGN_ID,
  BROADCAST_FIXTURE_NOW,
  BROADCAST_FIXTURE_OTHER_CAMPAIGN_ID,
  createBroadcastCampaignFixture,
} from "#test/fixtures/operations/broadcast-campaign.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleBroadcastDeliveryReceiptRepository (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
  });

  afterAll(async () => {
    await database.stop();
  });

  async function setup() {
    const { transactionHost, uow } = createDatabaseTransactionFixture(client);
    const campaignRepository = new DrizzleBroadcastCampaignRepository(transactionHost);
    await campaignRepository.acceptByRequestId(createBroadcastCampaignFixture());
    await campaignRepository.acceptByRequestId(
      createBroadcastCampaignFixture({
        id: BROADCAST_FIXTURE_OTHER_CAMPAIGN_ID,
        requestId: "0f8b8a52-5b0e-4f39-9f8b-6f3b3c1f2a11",
      }),
    );
    return { uow, repository: new DrizzleBroadcastDeliveryReceiptRepository(transactionHost) };
  }

  describeBroadcastDeliveryReceiptRepositoryContract(async () => (await setup()).repository);

  const receipt = {
    campaignId: BroadcastCampaignId.reconstitute(BROADCAST_FIXTURE_CAMPAIGN_ID),
    groupKey: "user-1",
    deliveredAt: BROADCAST_FIXTURE_NOW,
  };

  it("발송이 실패해 롤백되면 재시도가 같은 묶음을 다시 가져간다", async () => {
    // Given
    const { uow, repository } = await setup();
    const failedDelivery = uow.run(async () => {
      await repository.claim(receipt);
      throw new Error("알림 저장 실패");
    });
    await expect(failedDelivery).rejects.toThrow("알림 저장 실패");

    // When
    const claimed = await repository.claim(receipt);

    // Then
    expect(claimed).toBe(true);
  });

  it("같은 묶음을 두 작업이 동시에 처리하면 하나만 가져간다", async () => {
    // Given
    const { uow, repository } = await setup();

    // When
    const claims = await Promise.all([
      uow.run(() => repository.claim(receipt)),
      uow.run(() => repository.claim(receipt)),
    ]);

    // Then
    expect(claims.toSorted()).toEqual([false, true]);
  });
});
