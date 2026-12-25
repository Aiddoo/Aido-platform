import {
  SEND_UNAVAILABLE,
  type SendAvailability,
  toSendAvailability,
} from "../../shared/domain/send-availability.domain-service.js";
import { evaluateReminderNudgeCooldown } from "./reminder-nudge-cooldown.domain-service.js";
import { needsReminder } from "./reminder-nudge-eligibility.domain-service.js";

// 리마인드 콕 보내기와 같은 규칙을 같은 순서(친구 → 오늘 할 일 → 쿨다운)로 본다
export function resolveReminderNudgeAvailability(params: {
  readonly isFriend: boolean;
  readonly todayTodoCount: number;
  readonly lastSentAt: Temporal.Instant | null;
  readonly now: Temporal.Instant;
}): SendAvailability {
  if (!params.isFriend || !needsReminder(params.todayTodoCount)) {
    return SEND_UNAVAILABLE;
  }
  return toSendAvailability(
    evaluateReminderNudgeCooldown({ lastSentAt: params.lastSentAt, now: params.now }),
  );
}
