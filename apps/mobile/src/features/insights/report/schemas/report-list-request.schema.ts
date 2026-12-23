import { getAiReportsQuerySchema } from '@aido/api/contracts/ai/v1';
import type { z } from 'zod';

/** 계약은 문자열 query를 숫자로 바꿔 입력 타입이 unknown이다. 앱은 바꾼 뒤의 값을 보내고 기본값이 있는 칸은 생략한다 */
const getReportsQuerySchema = getAiReportsQuerySchema.partial({ limit: true });
export type GetAiReportsQuery = z.output<typeof getReportsQuerySchema>;
