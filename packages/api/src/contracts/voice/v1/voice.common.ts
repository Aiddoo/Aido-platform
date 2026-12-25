import { z } from "zod";

import { datetimeSchema } from "../../../common/datetime.js";
import { VOICE_NOTE_ID_MAX_LENGTH } from "../../../vocabulary/voice.constants.js";

/** 앱이 기기에서 만든 녹음 id. 서버는 뜻을 읽지 않는다. */
export const voiceNoteIdSchema = z.string().min(1).max(VOICE_NOTE_ID_MAX_LENGTH);

/** 말한 순간. 늦게 보내거나 다시 보내도 "오늘"·"내일"을 말한 날로 읽는다. 2.0.0 앱부터 보낸다. */
export const spokenAtSchema = datetimeSchema.meta({
  description:
    "말한 시각 (ISO 8601 UTC, 2.0.0+). 오늘·내일을 이 시각으로 읽는다. 생략하거나 서버 시각보다 늦으면 요청을 받은 시각을 쓴다",
});
