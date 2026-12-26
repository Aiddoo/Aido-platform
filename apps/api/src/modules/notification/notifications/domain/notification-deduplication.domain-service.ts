import { match } from "ts-pattern";

import type { NotificationType } from "../../shared/domain/notification-type.constants.js";

/** dedup 전략: 윈도우(ms) + 비교에 사용할 컨텍스트 키 */
export interface DeduplicationStrategy {
  windowMs: number;
  keys: Array<"friendId" | "todoId">;
}

/** dedup 판정에 필요한 알림 컨텍스트 */
export interface DeduplicationContext {
  userId: string;
  type: NotificationType;
  friendId?: string | null;
  todoId?: number | null;
}

/** 컨텍스트 키별로 추출된 값 (existsRecentNotification 조회 파라미터) */
export interface DeduplicationContextFields {
  friendId?: string;
  todoId?: number;
}

const DEDUPLICATION_WINDOW = {
  FOLLOW: 24 * 60 * 60_000, // 24시간
} as const;

// 하루 완료처럼 DB unique index가 막는 종류와 콕·응원처럼 쿨다운이 막는 종류는 여기 두지 않는다
const DEDUPLICATION_STRATEGIES: Partial<Record<NotificationType, DeduplicationStrategy>> = {
  FOLLOW_NEW: { windowMs: DEDUPLICATION_WINDOW.FOLLOW, keys: ["friendId"] },
  FOLLOW_ACCEPTED: { windowMs: DEDUPLICATION_WINDOW.FOLLOW, keys: ["friendId"] },
};

/** 타입별 dedup 전략 조회 (없으면 서비스 레이어 dedup 미적용) */
export function resolveDeduplicationStrategy(
  type: NotificationType,
): DeduplicationStrategy | undefined {
  return DEDUPLICATION_STRATEGIES[type];
}

export function buildDeduplicationKey(
  data: DeduplicationContext,
  strategy: DeduplicationStrategy,
): string {
  const parts = ["dedup", data.userId, data.type];
  for (const key of strategy.keys) {
    const value = data[key];
    if (value != null) {
      parts.push(`${key}:${String(value)}`);
    }
  }
  return parts.join(":");
}

export function buildDeduplicationContextFields(
  data: DeduplicationContext,
  strategy: DeduplicationStrategy,
): DeduplicationContextFields {
  const fields: DeduplicationContextFields = {};
  for (const key of strategy.keys) {
    match(key)
      .with("friendId", () => {
        if (data.friendId != null) {
          fields.friendId = data.friendId;
        }
      })
      .with("todoId", () => {
        if (data.todoId != null) {
          fields.todoId = data.todoId;
        }
      })
      .exhaustive();
  }
  return fields;
}
