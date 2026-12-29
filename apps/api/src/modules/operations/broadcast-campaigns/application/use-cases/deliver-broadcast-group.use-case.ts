import type { NotificationRecipientReaderPort } from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { currentJobSignal } from "#api/shared/application/job-cancellation";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { BroadcastCampaignId } from "../../domain/broadcast-campaign-id.vo.js";
import { BroadcastCampaignLogEvent } from "../broadcast-campaigns.log-events.js";
import { buildCampaignMessages } from "../messages/broadcast-message.messages.js";
import type { AdminBroadcastNotifierPort } from "../ports/admin-broadcast-notifier.port.js";
import type { BroadcastCampaignRepositoryPort } from "../ports/broadcast-campaign.repository.port.js";
import type { BroadcastDeliveryReceiptRepositoryPort } from "../ports/broadcast-delivery-receipt.repository.port.js";

export interface DeliverBroadcastGroupCommand {
  readonly campaignId: BroadcastCampaignId;
  readonly userIds: readonly UserId[];
}

export interface DeliverBroadcastGroupDependencies {
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly campaignRepository: Pick<BroadcastCampaignRepositoryPort, "findById">;
  readonly recipientReader: Pick<NotificationRecipientReaderPort, "getRecipientLookup">;
  readonly deliveryReceiptRepository: Pick<BroadcastDeliveryReceiptRepositoryPort, "claim">;
  readonly notifier: Pick<AdminBroadcastNotifierPort, "sendBatch">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/**
 * 수신자 현지 시각이 된 묶음의 알림을 만든다. 알림 행·발송 outbox는 한 transaction이고
 * 공급자 발송은 push-delivery 작업이 commit 뒤 처리한다. 캠페인이 사라졌으면 건너뛴다.
 * 작업은 at-least-once라 같은 transaction의 원장이 이미 보낸 묶음을 거른다.
 */
export class DeliverBroadcastGroupUseCase {
  readonly #dependencies: DeliverBroadcastGroupDependencies;

  constructor(dependencies: DeliverBroadcastGroupDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: DeliverBroadcastGroupCommand): Promise<void> {
    const {
      unitOfWork,
      campaignRepository,
      recipientReader,
      deliveryReceiptRepository,
      notifier,
      clock,
      logger,
    } = this.#dependencies;
    // 분배는 사용자를 캠페인마다 한 번만 지나가 첫 사용자가 묶음을 가른다. 이미 쌓인 작업에도 있는 값이다
    const [firstUserId] = command.userIds;
    if (firstUserId == null) {
      return;
    }
    const campaign = await campaignRepository.findById(command.campaignId);
    if (campaign == null) {
      logger.log({
        event: BroadcastCampaignLogEvent.DELIVERY_SKIPPED,
        campaignId: command.campaignId.value,
        reason: "campaign-not-found",
      });
      return;
    }

    const recipientOf = await recipientReader.getRecipientLookup(command.userIds);
    const messages = buildCampaignMessages({ campaign, userIds: command.userIds, recipientOf });
    const delivered = await unitOfWork.run(async () => {
      const isFirstDelivery = await deliveryReceiptRepository.claim({
        campaignId: command.campaignId,
        groupKey: firstUserId.value,
        deliveredAt: clock.now(),
      });
      currentJobSignal()?.throwIfAborted();
      return isFirstDelivery ? notifier.sendBatch(messages) : null;
    });
    if (delivered == null) {
      logger.log({
        event: BroadcastCampaignLogEvent.DELIVERY_SKIPPED,
        campaignId: command.campaignId.value,
        reason: "already-delivered",
      });
      return;
    }
    logger.log({
      event: BroadcastCampaignLogEvent.DELIVERY_SENT,
      campaignId: command.campaignId.value,
      recipientCount: command.userIds.length,
      queuedCount: delivered.count,
    });
  }
}
