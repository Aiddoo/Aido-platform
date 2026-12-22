import { BroadcastDeliveryReceiptRepositoryPort } from "#api/modules/operations/broadcast-campaigns/application/ports/broadcast-delivery-receipt.repository.port";
import type { BroadcastCampaignId } from "#api/modules/operations/broadcast-campaigns/domain/broadcast-campaign-id.vo";

export class InMemoryBroadcastDeliveryReceiptRepository extends BroadcastDeliveryReceiptRepositoryPort {
  readonly #claimed = new Set<string>();

  async claim(receipt: {
    readonly campaignId: BroadcastCampaignId;
    readonly groupKey: string;
  }): Promise<boolean> {
    const key = `${receipt.campaignId.value}:${receipt.groupKey}`;
    if (this.#claimed.has(key)) {
      return false;
    }
    this.#claimed.add(key);
    return true;
  }
}
