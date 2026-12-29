import { suggestionIdParamSchema } from '@aido/api/contracts/ai/v1';
import { suggestionActionSourceSchema } from '@src/shared/analytics/event-vocabulary';
import { routeIntegerStringSchema } from '@src/shared/schemas/route-params.schema';
import { z } from 'zod';

export const suggestionParamsSchema = z.object({
  suggestionId: routeIntegerStringSchema.pipe(suggestionIdParamSchema.shape.id),
});

/** 수락 시트를 연 곳. 없으면 제안 화면이다 */
export const suggestionSourceParamSchema = z.object({
  source: suggestionActionSourceSchema.catch('suggestions_screen'),
});
