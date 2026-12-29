import { DAY_MS } from "#api/shared/domain/time/time-units";

import type { CreateNotificationData } from "../../shared/domain/notification-draft.constants.js";
import { SentCheerId } from "./sent-cheer-id.vo.js";
import { SentNudgeId } from "./sent-nudge-id.vo.js";

// 구 작업과 알림 행 모두 할 일 콕에만 todoId가 있다. 두 콕의 번호는 서로 다른 시퀀스에서 나온다.
export function nudgeSource(todoId: number | null | undefined): "todo-nudge" | "reminder-nudge" {
  return todoId == null ? "reminder-nudge" : "todo-nudge";
}

export type SocialNotificationEvent =
  | { readonly source: ReturnType<typeof nudgeSource>; readonly id: SentNudgeId }
  | { readonly source: "cheer"; readonly id: SentCheerId };

type DeduplicationStrategy =
  | { readonly kind: "event"; readonly event: SocialNotificationEvent }
  | { readonly kind: "recent"; readonly windowMs: number; readonly friendId?: string | null };

export function resolveDeduplicationStrategy(
  data: CreateNotificationData,
): DeduplicationStrategy | null {
  if (data.type === "NUDGE_RECEIVED" && data.nudgeId != null) {
    return {
      kind: "event",
      event: { source: nudgeSource(data.todoId), id: SentNudgeId.reconstitute(data.nudgeId) },
    };
  }
  if (data.type === "CHEER_RECEIVED" && data.cheerId != null) {
    return {
      kind: "event",
      event: { source: "cheer", id: SentCheerId.reconstitute(data.cheerId) },
    };
  }
  if (data.type === "FOLLOW_NEW" || data.type === "FOLLOW_ACCEPTED") {
    return { kind: "recent", windowMs: DAY_MS, friendId: data.friendId };
  }
  return null;
}
