import { Inject, Injectable, Logger } from "@nestjs/common";
import { HttpClient, InjectHttpClient } from "@nestjs/http-client";
import { noop } from "es-toolkit";

import type { OutboundPolicy } from "#api/platform/resilience/outbound-policy";
import { OutboundPolicyRegistry } from "#api/platform/resilience/outbound-policy.registry";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { toIsoString } from "#api/shared/domain/time/instant";

import {
  AdminNotifierPort,
  type AdminNotifyOutcome,
} from "../../application/ports/admin-notifier.port.js";
import type { AdminNoticePrimitives } from "../../domain/admin-notice.aggregate.js";
import type { AdminNotificationChannel } from "../../domain/admin-notices.constants.js";
import {
  type OperationsAdminNoticesConfig,
  operationsAdminNoticesConfig,
} from "../../operations-admin-notices.config.js";
import { AdminNotifierProviderLogEvent } from "./admin-notifier-provider.log-events.js";
import { renderDiscordEmbed } from "./discord-embed.mapper.js";
import { DISCORD_WEBHOOK_POLICY } from "./discord-outbound.policy.js";

export const DISCORD_HTTP_CLIENT_NAME = "discord";

/** 응답 없는 webhook이 관리자 알림 worker 슬롯을 붙잡지 않도록 요청마다 끊는다. */
export const DISCORD_WEBHOOK_TIMEOUT_MS = 10_000;

const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

/**
 * Discord Webhook으로 관리자 알림을 보낸다. 채널(admin·payment)마다 webhook URL이 다르다.
 *
 * @see https://discord.com/developers/docs/resources/webhook#execute-webhook
 */
@Injectable()
export class DiscordAdminNotifierAdapter extends AdminNotifierPort {
  readonly #logger = new Logger(DiscordAdminNotifierAdapter.name);
  readonly #policy: OutboundPolicy;

  readonly #webhookUrls: Readonly<Record<AdminNotificationChannel, string | undefined>>;
  readonly #http: HttpClient;
  readonly #clock: ClockPort;

  constructor(
    @Inject(operationsAdminNoticesConfig.KEY)
    config: Pick<OperationsAdminNoticesConfig, "discordWebhookUrls">,
    @InjectHttpClient(DISCORD_HTTP_CLIENT_NAME) http: HttpClient,
    policies: OutboundPolicyRegistry,
    clock: ClockPort,
  ) {
    super();
    this.#webhookUrls = config.discordWebhookUrls;
    this.#http = http;
    this.#policy = policies.get(DISCORD_WEBHOOK_POLICY);
    this.#clock = clock;
  }

  async send(
    channel: AdminNotificationChannel,
    notice: AdminNoticePrimitives,
  ): Promise<AdminNotifyOutcome> {
    const webhookUrl = this.#webhookUrls[channel];
    if (webhookUrl == null || webhookUrl === "") {
      this.#logger.debug({
        event: AdminNotifierProviderLogEvent.PROVIDER_NOT_CONFIGURED,
        provider: "discord",
        channel,
      });
      return { status: "skipped", reason: "not_configured" };
    }

    try {
      const { data: response } = await this.#policy.execute((signal) =>
        this.#http.request(webhookUrl, {
          method: "POST",
          responseType: "response",
          retry: false,
          throwOnHttpError: false,
          timeout: DISCORD_WEBHOOK_TIMEOUT_MS,
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            embeds: [renderDiscordEmbed(notice, toIsoString(this.#clock.now()))],
          }),
        }),
      );

      // 상태 코드로 이미 발송 결과가 정해졌다. 본문을 버리다 실패해도 재발송하지 않는다.
      void response.body?.cancel().catch(noop);
      if (response.ok) {
        return { status: "sent" };
      }
      this.#logger.error({
        event: AdminNotifierProviderLogEvent.HTTP_FAILED,
        provider: "discord",
        channel,
        statusCode: response.status,
        errorType: "http",
      });
      return {
        status: "failed",
        retryable:
          response.status === HTTP_TOO_MANY_REQUESTS || response.status >= HTTP_SERVER_ERROR,
        statusCode: response.status,
      };
    } catch {
      this.#logger.error({
        event: AdminNotifierProviderLogEvent.REQUEST_FAILED,
        provider: "discord",
        channel,
        errorType: "transport",
      });
      return { status: "failed", retryable: true };
    }
  }
}
