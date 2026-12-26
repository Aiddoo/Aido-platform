import { z } from "zod";

import { ACTION_PLAN_LIMITS } from "../../../vocabulary/ai.constants.js";
import { PLAN_CATALOG } from "../../../vocabulary/plan-catalog.constants.js";
import { spokenAtSchema, voiceNoteIdSchema } from "./voice.common.js";

const voiceNoteSegmentSchema = z.object({
  startMs: z.int().nonnegative().meta({ description: "녹음 시작부터 이 문장까지의 시간 (밀리초)" }),
  text: z.string().min(1).meta({ description: "기기가 전사한 문장" }),
  isBookmarked: z.boolean().meta({ description: "녹음 중 중요 표시를 했는지" }),
});

/**
 * 글자 상한은 등급마다 달라 요청 schema가 아니라 서버 정책이 막는다(AI_1312).
 * 전체 크기는 라우트별 본문 크기 제한이 막는다.
 */
export const voiceNoteDigestRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "내용을 입력해주세요")
    .meta({
      description: `기기가 전사한 전체 글자. 등급별 상한(프리미엄 ${PLAN_CATALOG.VOICE_NOTE.perUse.maxCharacters.premium.toLocaleString("ko-KR")}자)을 넘으면 AI_1312`,
    }),
  durationSeconds: z.int().nonnegative().meta({ description: "녹음 길이 (초)" }),
  segments: z
    .array(voiceNoteSegmentSchema)
    .max(ACTION_PLAN_LIMITS.DIGEST_MAX_SEGMENTS)
    .meta({
      description: `문장 단위 전사 (최대 ${ACTION_PLAN_LIMITS.DIGEST_MAX_SEGMENTS}개). 핵심 포인트의 시각을 이 값에서 찾는다. 없으면 빈 배열`,
    }),
  spokenAt: spokenAtSchema.optional(),
  notifyWhenDone: z
    .object({
      noteId: voiceNoteIdSchema.meta({
        description: "앱이 기기에 둔 녹음의 id. 알림을 누르면 이 녹음을 연다",
      }),
    })
    .optional()
    .meta({
      description:
        "보내면 앱이 연결을 끊어도 끝까지 정리하고, 처음 끝났을 때 VOICE_NOTE_DIGEST_READY 알림을 보낸다 (2.0.0+). 생략하면 연결이 끊길 때 멈추고 환불한다",
    }),
});

export type VoiceNoteDigestRequest = z.infer<typeof voiceNoteDigestRequestSchema>;
