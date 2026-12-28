import { resolveSupportedLocale, type SupportedLocale } from "@aido/api/vocabulary";
import { memoize } from "es-toolkit";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { BroadcastAction } from "../../domain/broadcast-action.vo.js";
import type { BroadcastCampaign } from "../../domain/broadcast-campaign.aggregate.js";
import type { AdminBroadcastType } from "../../domain/broadcast-campaigns.constants.js";
import type { BroadcastContent } from "../../domain/broadcast-content.vo.js";
import type { BroadcastMessageReadModel } from "../read-models/broadcast-message.read-model.js";
import type { BroadcastRecipientReadModel } from "../read-models/broadcast-recipient.read-model.js";

interface MessageSource {
  readonly content: BroadcastContent;
  readonly type: AdminBroadcastType;
  readonly purpose: BroadcastMessageReadModel["purpose"];
  readonly action: BroadcastAction | null;
  readonly force: boolean;
  readonly campaignKey?: string;
}

function toMessage(source: MessageSource, userId: UserId): BroadcastMessageReadModel {
  const { content, action } = source;
  return {
    userId: userId.value,
    type: source.type,
    purpose: source.purpose,
    title: content.title,
    body: content.body,
    action: action?.toPrimitives(),
    metadata: action?.url ? { externalUrl: action.url } : undefined,
    force: source.force,
    ...(source.campaignKey != null && { campaignKey: source.campaignKey }),
  };
}

export function buildTargetedMessages(
  source: Omit<MessageSource, "type" | "campaignKey">,
  userIds: readonly UserId[],
): BroadcastMessageReadModel[] {
  return userIds.map((userId) => toMessage({ ...source, type: "ADMIN_TARGETED" }, userId));
}

export function buildCampaignMessages(params: {
  readonly campaign: BroadcastCampaign;
  readonly userIds: readonly UserId[];
  readonly recipients: ReadonlyMap<string, BroadcastRecipientReadModel>;
}): BroadcastMessageReadModel[] {
  const { campaign, userIds, recipients } = params;
  const contentOf = memoize((locale: SupportedLocale) => campaign.contentFor(locale));

  return userIds.map((userId) => {
    const locale = resolveSupportedLocale(recipients.get(userId.value)?.locale);
    return toMessage(
      {
        content: contentOf(locale),
        type: "ADMIN_BROADCAST",
        purpose: campaign.purpose,
        action: campaign.action,
        force: campaign.isForced(),
        campaignKey: campaign.campaignKey,
      },
      userId,
    );
  });
}
