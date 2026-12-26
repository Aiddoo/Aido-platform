import { z } from "zod";

import { entityIdSchema } from "../../../common/entity-id.js";
import { PAGE_SIZE } from "../../../vocabulary/pagination.constants.js";

export const getBlockedUsersQuerySchema = z.object({
  cursor: entityIdSchema
    .optional()
    .meta({ description: "페이지네이션 커서. 이전 응답의 nextCursor (선택)" }),
  limit: z
    .string()
    .regex(/^\d+$/, "숫자만 입력 가능합니다")
    .transform(Number)
    .pipe(z.int().min(1).max(PAGE_SIZE.SOCIAL_MAX))
    .optional()
    .default(PAGE_SIZE.DEFAULT)
    .meta({
      description: `페이지 크기 (1-${PAGE_SIZE.SOCIAL_MAX}, 기본값: ${PAGE_SIZE.DEFAULT})`,
    }),
});
