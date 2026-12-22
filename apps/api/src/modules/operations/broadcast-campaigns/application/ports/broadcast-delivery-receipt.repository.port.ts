import type { BroadcastCampaignId } from "../../domain/broadcast-campaign-id.vo.js";

/** 묶음 발송 원장. 활성 UoW에 써서 알림과 함께 커밋·롤백된다. */
export abstract class BroadcastDeliveryReceiptRepositoryPort {
  /** 처음 기록하면 true, 같은 (캠페인, 묶음)을 이미 기록했으면 아무것도 바꾸지 않고 false다. */
  abstract claim(receipt: {
    readonly campaignId: BroadcastCampaignId;
    readonly groupKey: string;
    readonly deliveredAt: Temporal.Instant;
  }): Promise<boolean>;
}
