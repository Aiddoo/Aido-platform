import { z } from "zod";

import { entityIdSchemaWithMessage } from "../../../common/entity-id.js";
import { CHEER_LIMITS } from "../../../vocabulary/cheer.constants.js";
import { PAGE_SIZE } from "../../../vocabulary/pagination.constants.js";

export const createCheerSchema = z.object({
  receiverId: entityIdSchemaWithMessage("유효하지 않은 사용자 ID입니다").meta({
    description: "받을 사용자 ID (예: clz7x5p8k0001qz0z8z8z8z8z)",
  }),
  message: z
    .string()
    .max(
      CHEER_LIMITS.MAX_MESSAGE_LENGTH,
      `메시지는 ${CHEER_LIMITS.MAX_MESSAGE_LENGTH}자 이내여야 합니다`,
    )
    .optional()
    .meta({ description: "응원 메시지 (선택, 최대 200자)" }),
});

export const markCheersReadSchema = z.object({
  cheerIds: z
    .array(z.int().positive("유효하지 않은 응원 ID입니다"))
    .min(1, "최소 1개의 응원 ID가 필요합니다")
    .max(100, "한 번에 최대 100개까지 처리 가능합니다")
    .meta({ description: "응원 ID 배열 (1-100개, 양의 정수)" }),
});

export const getCheersQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "최소 1개 이상 조회해야 합니다")
    .max(PAGE_SIZE.SOCIAL_MAX, `최대 ${PAGE_SIZE.SOCIAL_MAX}개까지 조회 가능합니다`)
    .default(PAGE_SIZE.DEFAULT)
    .meta({ description: `조회할 개수 (1-${PAGE_SIZE.SOCIAL_MAX}, 기본값: ${PAGE_SIZE.DEFAULT})` }),
  cursor: z.coerce
    .number()
    .int()
    .nonnegative("유효하지 않은 커서입니다")
    .optional()
    .meta({ description: "페이지네이션 커서 (0 이상의 정수)" }),
});

export const cheerIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive("유효하지 않은 응원 ID입니다")
    .meta({ description: "응원 고유 ID (양의 정수, 예: 1)" }),
});
