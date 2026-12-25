import { MINUTE_MS } from "#api/shared/domain/time/time-units";

// 빠른 말하기는 화면 앞에서 기다리는 요청이라 재시도가 몇 분 안에 끝난다
export const QUICK_PLAN_REPLAY = {
  namespace: "quick-plan",
  ttlMs: 10 * MINUTE_MS,
  // 힙 384MiB 안에서 결과 하나가 최악 100KB여도 20MB를 넘지 않는 수다
  maxItems: 200,
} as const;

// 공용 캐시가 아닌 재생 전용 저장소 안의 키라 접두사 없이 흐름 namespace로 나눈다
export const PlanResultReplayKey = {
  result: (namespace: string, userId: string, idempotencyKey: string) =>
    `${namespace}:${userId}:${idempotencyKey}`,
} as const;
