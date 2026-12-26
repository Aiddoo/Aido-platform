import { defineRateLimits } from "#api/platform/throttle/rate-limits";

// 저장된 리포트가 있으면 AI를 부르지 않으므로, 이 한도는 실패를 되풀이하는 요청의 AI 비용을 막는다
export const AiReportRateLimits = defineRateLimits({
  createFirst: { limitPerMinute: 2, limitPerDay: 10 },
});
