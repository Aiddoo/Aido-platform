import {
  SEND_UNAVAILABLE,
  type SendAvailability,
  toSendAvailability,
} from "../../shared/domain/send-availability.domain-service.js";
import { evaluateNudgeCooldown } from "./nudge-cooldown.domain-service.js";
import { canNudgeTodoOn, type NudgeableTodo } from "./nudge-eligibility.domain-service.js";

// 콕 보내기와 같은 두 규칙을 같은 순서로 본다. 하루 횟수는 사람 전체에 걸린 값이라 줄 상태에 넣지 않는다
export function resolveNudgeAvailability(params: {
  readonly todo: NudgeableTodo;
  readonly today: Temporal.PlainDate;
  readonly lastSentAt: Temporal.Instant | null;
  readonly now: Temporal.Instant;
}): SendAvailability {
  if (!canNudgeTodoOn(params.todo, params.today)) {
    return SEND_UNAVAILABLE;
  }
  return toSendAvailability(
    evaluateNudgeCooldown({ lastSentAt: params.lastSentAt, now: params.now }),
  );
}
