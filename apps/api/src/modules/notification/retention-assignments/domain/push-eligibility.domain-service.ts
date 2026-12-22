import { resolveDeliveryTimezone } from "#api/shared/domain/time/timezone-name";
import { Timezone } from "#api/shared/domain/time/timezone.vo";

import {
  isWithinQuietHours,
  PUSH_QUIET_HOURS_WINDOW,
} from "../../shared/domain/quiet-hours.domain-service.js";

export interface RetentionPushEligibilityInput {
  readonly pushEnabled: boolean;
  readonly marketingPushAgreedAt: Temporal.Instant | null;
  readonly activeTokenCount: number;
  readonly timezone: string;
  readonly now: Temporal.Instant;
}

export function retentionPushSkipReason(input: RetentionPushEligibilityInput): string | null {
  if (!input.pushEnabled) {
    return "PUSH_DISABLED";
  }
  if (!input.marketingPushAgreedAt) {
    return "MARKETING_CONSENT_REQUIRED";
  }
  if (input.activeTokenCount === 0) {
    return "NO_ACTIVE_TOKEN";
  }
  const isQuiet = isWithinQuietHours({
    instant: input.now,
    timezone: Timezone.reconstitute(resolveDeliveryTimezone(input.timezone)),
    window: PUSH_QUIET_HOURS_WINDOW,
  });
  return isQuiet ? "MARKETING_QUIET_HOURS" : null;
}
