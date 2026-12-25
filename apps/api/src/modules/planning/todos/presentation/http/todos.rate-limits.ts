import { defineRateLimits } from "#api/platform/throttle/rate-limits";

// 한 번에 200개까지 옮겨 요청 하나가 할 일 200행을 잠근다. 되돌리기를 거듭 눌러도 남을 만큼만 받는다
export const TodoRateLimits = defineRateLimits({
  updateSchedules: { limitPerMinute: 20 },
});
