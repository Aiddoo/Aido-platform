import type { NotificationPurpose } from "@aido/api/vocabulary";
import { Inject, Injectable, type PipeTransform } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";

import { jobConfig } from "#api/platform/config/job.config";

import { engagementDeliveryUnavailable } from "../../application/broadcast-campaigns.errors.js";

@Injectable()
export class BroadcastPurposePipe implements PipeTransform {
  readonly #workerHandoff: boolean;

  constructor(@Inject(jobConfig.KEY) config: Pick<ConfigType<typeof jobConfig>, "workerHandoff">) {
    this.#workerHandoff = config.workerHandoff;
  }

  transform<T extends { readonly purpose: NotificationPurpose }>(request: T): T {
    // 이전 워커가 캠페인을 읽으면 광고 목적이 사라져 수신 동의를 건너뛸 수 있다.
    if (this.#workerHandoff && request.purpose === "ENGAGEMENT") {
      throw engagementDeliveryUnavailable();
    }
    return request;
  }
}
