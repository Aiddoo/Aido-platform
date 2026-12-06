import type { RedisOptions } from "ioredis";

export interface RedisTimeoutSettings {
  readonly connectTimeoutMs: number;
  readonly commandTimeoutMs: number;
}

/**
 * 명령용(캐시/락/스로틀/dedup/헬스) 클라이언트 옵션 — fail-fast
 *
 * Redis 단절 시 명령이 오프라인 큐에서 무한 대기하지 않고 즉시 reject되어
 * 소비처의 fail-open/fail-closed 처리가 작동하도록 한다:
 * - `enableOfflineQueue: false`: 단절 중 명령 즉시 reject (핵심)
 * - `commandTimeout`: 연결은 살아있는데 응답이 없는 blackhole 상황 상한
 * - `maxRetriesPerRequest: 1`: 재연결 후 1회만 재시도
 *
 * retryStrategy·keepAlive는 ioredis 6 기본값(지수 백오프 상한 5초, keepAlive 30초)을 쓴다.
 * 백그라운드 자동 재접속이 half-open probe 역할을 하므로 복구 시 별도 조치 없이 정상화된다.
 */
export function buildCommandRedisOptions(settings: RedisTimeoutSettings): RedisOptions {
  return {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: settings.commandTimeoutMs,
    connectTimeout: settings.connectTimeoutMs,
    enableReadyCheck: true,
    connectionName: "aido-command",
    // 6.1 기본 "auto"는 연결마다 CLIENT MAINT_NOTIFICATIONS를 보내는데 Valkey가 거부한다
    maintNotifications: "disabled",
  };
}
