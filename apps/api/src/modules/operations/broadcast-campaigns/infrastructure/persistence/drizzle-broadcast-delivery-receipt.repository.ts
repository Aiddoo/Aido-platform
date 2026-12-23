import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { broadcastDeliveryReceipt } from "#api/platform/database/schema/operations.schema";

import { BroadcastDeliveryReceiptRepositoryPort } from "../../application/ports/broadcast-delivery-receipt.repository.port.js";
import type { BroadcastCampaignId } from "../../domain/broadcast-campaign-id.vo.js";

@Injectable()
export class DrizzleBroadcastDeliveryReceiptRepository extends BroadcastDeliveryReceiptRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    super();
    this.#transactionHost = transactionHost;
  }

  async claim(receipt: {
    readonly campaignId: BroadcastCampaignId;
    readonly groupKey: string;
    readonly deliveredAt: Temporal.Instant;
  }): Promise<boolean> {
    const inserted = await this.#transactionHost.tx
      .insert(broadcastDeliveryReceipt)
      .values({
        campaignId: receipt.campaignId.value,
        groupKey: receipt.groupKey,
        deliveredAt: receipt.deliveredAt,
      })
      .onConflictDoNothing({
        target: [broadcastDeliveryReceipt.campaignId, broadcastDeliveryReceipt.groupKey],
      })
      .returning({ groupKey: broadcastDeliveryReceipt.groupKey });
    return inserted.length === 1;
  }
}
