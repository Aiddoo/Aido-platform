import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { z } from 'zod';

import { aiReportSchema } from './report.model';

/** 최신부터 받는 리포트 한 쪽 */
const aiReportPageSchema = cursorPageSchema(aiReportSchema, z.int());
export type AiReportPage = z.infer<typeof aiReportPageSchema>;
