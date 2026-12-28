import type { RedisOptions } from "ioredis";

export interface RedisTimeoutSettings {
  readonly connectTimeoutMs: number;
  readonly commandTimeoutMs: number;
}

// 명령 만료만으로는 응답 대기열에서 빠지지 않는다. 응답 없는 소켓을 닫고 이미 보낸 쓰기는 반복하지 않는다.
export function buildCommandRedisOptions(settings: RedisTimeoutSettings): RedisOptions {
  return {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: settings.commandTimeoutMs,
    socketTimeout: settings.commandTimeoutMs,
    autoResendUnfulfilledCommands: false,
    connectTimeout: settings.connectTimeoutMs,
    enableReadyCheck: true,
    connectionName: "aido-command",
    // 6.1 기본 "auto"는 연결마다 CLIENT MAINT_NOTIFICATIONS를 보내는데 Valkey가 거부한다
    maintNotifications: "disabled",
  };
}
