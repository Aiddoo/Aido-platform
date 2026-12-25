import { z } from "zod";

import { AI_REPORT_PAGE_SIZE } from "../../../vocabulary/ai.constants.js";
import { reportTypeSchema } from "./ai-report.response.js";

export const getAiReportsQuerySchema = z.object({
  type: reportTypeSchema
    .optional()
    .meta({ description: "리포트 종류 (WEEKLY | MONTHLY, 생략 시 전체)" }),
  cursor: z.coerce
    .number()
    .int()
    .positive("유효하지 않은 커서입니다")
    .optional()
    .meta({ description: "이어 받을 위치 (이전 응답의 pagination.nextCursor, 생략 시 최신부터)" }),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(AI_REPORT_PAGE_SIZE.MAX)
    .default(AI_REPORT_PAGE_SIZE.DEFAULT)
    .meta({
      description: `페이지 크기 (1-${AI_REPORT_PAGE_SIZE.MAX}, 기본값: ${AI_REPORT_PAGE_SIZE.DEFAULT})`,
    }),
});

export const aiReportIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive("유효하지 않은 리포트 ID입니다")
    .meta({ description: "AI 리포트 고유 ID (양의 정수, 예: 1)" }),
});
