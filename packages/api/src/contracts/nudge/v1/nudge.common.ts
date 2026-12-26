import { z } from "zod";

import { nullableDatetimeSchema } from "../../../common/datetime.js";
import {
  NUDGE_AVAILABILITY_STATES,
  NUDGE_REPLY_KINDS,
} from "../../../vocabulary/nudge.constants.js";

export const nudgeReplyKindSchema = z.enum(NUDGE_REPLY_KINDS);

/** 목록 줄에 싣는 콕 상태. 보는 사람이 보낸 콕만 센다. 모르는 새 상태는 UNAVAILABLE로 읽어 거절될 버튼을 켜지 않는다. */
export const nudgeAvailabilitySchema = z.object({
  state: z.enum(NUDGE_AVAILABILITY_STATES).catch("UNAVAILABLE").meta({
    description:
      "콕 상태 (AVAILABLE: 지금 보낼 수 있음, SENT: 내가 보냈고 아직 다시 보낼 수 없음, UNAVAILABLE: 보낼 대상이 아님. 앱이 모르는 값은 UNAVAILABLE로 읽는다)",
  }),
  availableAt: nullableDatetimeSchema.meta({
    description: "다시 보낼 수 있는 시각 (ISO 8601 UTC, SENT일 때만 값이 있고 나머지는 null)",
  }),
});
