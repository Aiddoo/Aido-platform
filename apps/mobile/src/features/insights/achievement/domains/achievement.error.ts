import { ErrorCode } from '@aido/api/errors';
import { isApiError } from '@src/shared/errors';

/** 그 주에 받은 배지가 없다(ACHIEVEMENT_1801). 다시 시도해도 같다 */
export function isWeeklyAchievementNotFoundError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.ACHIEVEMENT_1801);
}
