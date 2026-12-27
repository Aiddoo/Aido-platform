import { VOICE_DIGEST_REPLAY_HOURS } from "@aido/api/vocabulary";

import { HOUR_MS } from "#api/shared/domain/time/time-units";

// 화면을 닫고 다 됐다는 알림을 나중에 눌러도 결과를 돌려준다. 알림이 살아 있는 24시간과 같다
export const VOICE_DIGEST_REPLAY = {
  namespace: "voice-note-digest",
  ttlMs: VOICE_DIGEST_REPLAY_HOURS * HOUR_MS,
  // 결과 하나가 최악 100KB여도 10MB를 넘지 않는 수다
  maxItems: 100,
} as const;
