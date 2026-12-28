import type { OutboundPolicySpec } from "#api/platform/resilience/outbound-policy";

import { EXPO_PUSH_CHANNEL_CONFIG } from "./expo-push-channel.constants.js";

/**
 * Expo 푸시 발송·receipt 조회. SDK가 abort signal을 받지 않아 30초를 넘기면 기다리기를 멈추고
 * 재시도 가능한 transport 오류로 넘긴다(재시도는 SDK·pg-boss 한 층). 무료·비동기라 회로는 두지 않는다.
 */
export const EXPO_PUSH_POLICY: OutboundPolicySpec = { name: "expo", timeoutMs: 30_000 };

// HTTP 요청이 실제로 끝날 때까지 자리를 유지한다. 대기는 pg-boss의 재시도 정책에 맡긴다.
export const EXPO_REQUEST_POLICY: OutboundPolicySpec = {
  name: "expo:requests",
  bulkhead: { limit: EXPO_PUSH_CHANNEL_CONFIG.maxConcurrentRequests, queue: 0 },
};
