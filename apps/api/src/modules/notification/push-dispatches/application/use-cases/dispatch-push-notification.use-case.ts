import type { PushDispatchSkipReason } from "@aido/api/vocabulary";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type ActivePushTokenReaderPort,
  type ActivePushTokenReadModel,
  type PushTokenCachePort,
  type PushTokenRepositoryPort,
  toActivePushTokens,
} from "../../../push-devices/notification-push-devices.public.js";
import {
  notificationMinAppVersion,
  supportsNotificationType,
} from "../../../shared/domain/notification-client-capability.domain-service.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import {
  FEATURE_DISCOVERY_CAMPAIGN_KEY,
  supportsFeatureDiscoveryMarketing,
} from "../../domain/feature-marketing-capability.domain-service.js";
import { pushBadgeFor } from "../../domain/push-badge.domain-service.js";
import type { PushMessageContent, PushSendResult } from "../ports/push-channel.port.js";
import { countOutcomes, tokensToRevoke } from "../push-delivery-results.mapper.js";
import { PushDispatchLogEvent } from "../push-dispatches.log-events.js";
import type { CountPushBadgesUseCase } from "./count-push-badges.use-case.js";
import type { ResolveNoActiveTokenReasonsUseCase } from "./resolve-no-active-token-reasons.use-case.js";
import type { SendPushMessagesUseCase } from "./send-push-messages.use-case.js";

export interface DispatchPushNotificationCommand {
  readonly data: CreateNotificationData;
  readonly payload: PushMessageContent;
  readonly resolvedTokens?: ReadonlySet<string>;
}

export type SinglePushNotificationDeliveryResult =
  | {
      readonly status: "sent";
      readonly results: PushSendResult[];
    }
  | {
      readonly status: "skipped";
      readonly reason: PushDispatchSkipReason;
    };

interface DispatchPushNotificationDependencies {
  readonly pushTokenRepository: Pick<
    PushTokenRepositoryPort,
    "deactivateInvalidTokens" | "listPushTokensByUser"
  >;
  readonly sendMessages: Pick<SendPushMessagesUseCase, "execute">;
  readonly countPushBadges: Pick<CountPushBadgesUseCase, "execute">;
  readonly activePushTokenReader: Pick<ActivePushTokenReaderPort, "listByUserId">;
  readonly pushTokenCache: Pick<PushTokenCachePort, "invalidatePushTokens">;
  readonly noActiveTokenReasons: Pick<ResolveNoActiveTokenReasonsUseCase, "execute">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "debug" | "warn">;
}

// 한 사람의 활성·capability 토큰으로 보내고 무효 토큰을 정리한다
export class DispatchPushNotificationUseCase {
  readonly #dependencies: DispatchPushNotificationDependencies;

  constructor(dependencies: DispatchPushNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    command: DispatchPushNotificationCommand,
  ): Promise<SinglePushNotificationDeliveryResult> {
    const tokenResolution = await this.#resolveTokens(command.data);
    if (tokenResolution.status === "skipped") {
      return tokenResolution;
    }

    const { userId } = command.data;
    const tokens = tokenResolution.tokens.filter(
      ({ token }) => !command.resolvedTokens?.has(token),
    );
    const badgeCounts = await this.#dependencies.countPushBadges.execute(
      tokens.map(({ appVersion }) => ({ userId, appVersion })),
    );
    const results = await this.#dependencies.sendMessages.execute(
      tokens.map(({ channel, token, platform, appVersion }) => {
        const badge = pushBadgeFor({ userId, appVersion }, badgeCounts);
        return { ...command.payload, channel, token, platform, ...(badge != null && { badge }) };
      }),
    );
    const revokedTokens = tokensToRevoke(results);
    if (revokedTokens.length > 0) {
      const { userIds } = await this.#dependencies.pushTokenRepository.deactivateInvalidTokens(
        revokedTokens,
        this.#dependencies.clock.now(),
      );
      await this.#dependencies.pushTokenCache.invalidatePushTokens([
        UserId.reconstitute(userId),
        ...userIds,
      ]);
      this.#dependencies.logger.warn({
        event: PushDispatchLogEvent.PUSH_NOTIFICATION_DELIVERY_INVALID_TOKENS_DEACTIVATED,
        count: revokedTokens.length,
      });
    }
    this.#dependencies.logger.debug({
      event: PushDispatchLogEvent.PUSH_NOTIFICATION_DELIVERY_SINGLE_SENT,
      userId,
      ...countOutcomes(results),
    });
    return { status: "sent", results };
  }

  async #resolveTokens(
    data: CreateNotificationData,
  ): Promise<
    | { readonly status: "resolved"; readonly tokens: readonly ActivePushTokenReadModel[] }
    | { readonly status: "skipped"; readonly reason: PushDispatchSkipReason }
  > {
    const requiresFeatureCapability = data.campaignKey === FEATURE_DISCOVERY_CAMPAIGN_KEY;
    const requiresAppVersion = notificationMinAppVersion(data.type) != null;
    if (requiresFeatureCapability || requiresAppVersion) {
      const records = await this.#dependencies.pushTokenRepository.listPushTokensByUser({
        userId: UserId.reconstitute(data.userId),
        activeOnly: true,
      });
      if (records.length === 0) {
        return {
          status: "skipped",
          reason: await this.#noActiveTokenReason(data.userId),
        };
      }

      const tokens = toActivePushTokens(
        records.filter(
          (record) =>
            (!requiresFeatureCapability || supportsFeatureDiscoveryMarketing(record)) &&
            supportsNotificationType(data.type, record.appVersion),
        ),
      );
      return tokens.length > 0
        ? { status: "resolved", tokens }
        : { status: "skipped", reason: "UNSUPPORTED_APP_CAPABILITY" };
    }

    const tokens = await this.#dependencies.activePushTokenReader.listByUserId(
      UserId.reconstitute(data.userId),
    );
    return tokens.length > 0
      ? { status: "resolved", tokens }
      : {
          status: "skipped",
          reason: await this.#noActiveTokenReason(data.userId),
        };
  }

  async #noActiveTokenReason(userId: string): Promise<PushDispatchSkipReason> {
    const reasons = await this.#dependencies.noActiveTokenReasons.execute([userId]);
    return reasons.get(userId) ?? "NO_ACTIVE_TOKEN";
  }
}
