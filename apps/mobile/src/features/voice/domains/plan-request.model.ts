import { z } from 'zod';

import { isPlanKeyConflictError } from './voice.error';

/** 기기에 남기는 요청의 표시. 같은 내용은 같은 키로 보내고, 내용이 바뀌면 새 키를 쓰도록 지문을 함께 든다 */
export const planRequestKeySchema = z.object({
  idempotencyKey: z.string().min(1),
  fingerprint: z.string(),
});
export type PlanRequestKey = z.infer<typeof planRequestKeySchema>;

export interface PreparedPlanRequest<TInput> {
  fingerprint: string;
  idempotencyKey: string;
  input: TInput;
}

interface PreparePlanRequestInput<TInput> {
  previous: PlanRequestKey | null;
  input: TInput;
  createIdempotencyKey: () => string;
}

export const PlanRequestPolicy = {
  preparePlanRequest<TInput>({
    previous,
    input,
    createIdempotencyKey,
  }: PreparePlanRequestInput<TInput>): PreparedPlanRequest<TInput> {
    const fingerprint = JSON.stringify(input);
    const idempotencyKey =
      previous?.fingerprint === fingerprint ? previous.idempotencyKey : createIdempotencyKey();
    return { fingerprint, idempotencyKey, input };
  },

  // AI_1318(같은 키로 다른 내용)만 새 키(null)를 쓰고, 그 밖은 같은 키로 다시 보내 서버가 한 번만 차감한다
  findRequestToRetry<TInput>(
    request: PreparedPlanRequest<TInput> | null,
    error: unknown,
  ): PreparedPlanRequest<TInput> | null {
    return isPlanKeyConflictError(error) ? null : request;
  },
};
