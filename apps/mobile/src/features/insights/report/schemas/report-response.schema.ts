import {
  aiReportListResponseSchema,
  aiReportResponseSchema,
  aiReportSchema,
} from '@aido/api/contracts/ai/v1';
import { z } from 'zod';

/** 계약은 선택 칸이지만 지금 서버는 글의 출처를 항상 보낸다 */
export const reportSchema = aiReportSchema.required({ aiContentSource: true });
export type ReportResponse = z.output<typeof reportSchema>;

export const reportEnvelopeSchema = aiReportResponseSchema.extend({ report: reportSchema });
export const reportPageEnvelopeSchema = aiReportListResponseSchema.extend({
  reports: z.array(reportSchema),
});
export type ReportPageEnvelope = z.output<typeof reportPageEnvelopeSchema>;
