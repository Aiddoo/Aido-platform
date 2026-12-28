import { revokesPushToken } from "../domain/push-failure-kind.constants.js";
import type { PushSendResult } from "./ports/push-channel.port.js";

export function tokensToRevoke(results: readonly PushSendResult[]): string[] {
  return results.flatMap((result) =>
    result.status === "rejected" && revokesPushToken(result.failure.kind) ? [result.token] : [],
  );
}

export function countOutcomes(results: readonly PushSendResult[]): {
  readonly successCount: number;
  readonly failureCount: number;
  readonly unconfirmedCount: number;
} {
  const successCount = results.filter((result) => result.status === "accepted").length;
  const failureCount = results.filter((result) => result.status === "rejected").length;
  const unconfirmedCount = results.length - successCount - failureCount;
  return { successCount, failureCount, unconfirmedCount };
}
