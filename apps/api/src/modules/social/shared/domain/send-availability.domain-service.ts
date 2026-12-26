import type { SendCooldown } from "./send-cooldown.domain-service.js";

/** 목록 줄에서 지금 보낼 수 있는지. SENT만 다시 보낼 수 있는 시각이 있다 */
export type SendAvailability =
  | { readonly state: "AVAILABLE" | "UNAVAILABLE"; readonly availableAt: null }
  | { readonly state: "SENT"; readonly availableAt: Temporal.Instant };

export const SEND_UNAVAILABLE: SendAvailability = { state: "UNAVAILABLE", availableAt: null };

export function toSendAvailability(cooldown: SendCooldown): SendAvailability {
  if (cooldown.endsAt == null) {
    return { state: "AVAILABLE", availableAt: null };
  }
  return { state: "SENT", availableAt: cooldown.endsAt };
}
