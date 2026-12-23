import type { BroadcastDeliveryReceiptRepositoryPort } from "#api/modules/operations/broadcast-campaigns/application/ports/broadcast-delivery-receipt.repository.port";
import { BroadcastCampaignId } from "#api/modules/operations/broadcast-campaigns/domain/broadcast-campaign-id.vo";
import {
  BROADCAST_FIXTURE_CAMPAIGN_ID,
  BROADCAST_FIXTURE_NOW,
  BROADCAST_FIXTURE_OTHER_CAMPAIGN_ID,
} from "#test/fixtures/operations/broadcast-campaign.fixture";

function receipt(campaignId: string, groupKey: string) {
  return {
    campaignId: BroadcastCampaignId.reconstitute(campaignId),
    groupKey,
    deliveredAt: BROADCAST_FIXTURE_NOW,
  };
}

/** 저장소는 BROADCAST_FIXTURE_CAMPAIGN_ID·BROADCAST_FIXTURE_OTHER_CAMPAIGN_ID 캠페인이 있는 상태로 만든다. */
export function describeBroadcastDeliveryReceiptRepositoryContract(
  createRepository: () => Promise<BroadcastDeliveryReceiptRepositoryPort>,
): void {
  describe("캠페인 묶음 발송 원장 계약", () => {
    it("처음 보는 묶음은 기록하고 같은 묶음을 다시 claim하면 false다", async () => {
      // Given
      const repository = await createRepository();

      // When
      const first = await repository.claim(receipt(BROADCAST_FIXTURE_CAMPAIGN_ID, "user-1"));
      const second = await repository.claim(receipt(BROADCAST_FIXTURE_CAMPAIGN_ID, "user-1"));

      // Then
      expect([first, second]).toEqual([true, false]);
    });

    it("묶음이나 캠페인이 다르면 각각 기록한다", async () => {
      // Given
      const repository = await createRepository();
      await repository.claim(receipt(BROADCAST_FIXTURE_CAMPAIGN_ID, "user-1"));

      // When
      const otherGroup = await repository.claim(receipt(BROADCAST_FIXTURE_CAMPAIGN_ID, "user-2"));
      const otherCampaign = await repository.claim(
        receipt(BROADCAST_FIXTURE_OTHER_CAMPAIGN_ID, "user-1"),
      );

      // Then
      expect([otherGroup, otherCampaign]).toEqual([true, true]);
    });
  });
}
