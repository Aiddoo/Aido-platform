import { ErrorCode, HttpStatus, todoBatchLineRejectedErrorDetailsSchema } from '@aido/api/errors';
import { ApiError, isApiError } from '@src/shared/errors';

import {
  findTodoSeriesFailure,
  isRepeatRuleRejected,
  isTodoSeriesFailure,
} from './todo-series.error';

/** 서버는 지운 할 일과 볼 권한이 없는 할 일을 모두 TODO_0801로 답한다 */
export function isTodoUnavailableError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_0801);
}

/** 할 일은 있는데 그 하위 할 일이 없다. 다른 기기에서 먼저 지웠다 */
export function isSubTodoUnavailableError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_0822);
}

/** 지우기로 했지만 아직 보내지 않은 할 일의 상세. 서버가 지운 뒤에 줄 답과 같아 화면이 지운 할 일을 한 가지로 다룬다 */
export function createTodoUnavailableError(message: string) {
  return new ApiError(ErrorCode.TODO_0801, message, HttpStatus.NOT_FOUND);
}

/** 친구가 끊거나 차단해 친구의 할 일·완료 현황을 더는 볼 수 없다. 다시 시도해도 같아 안내와 내 피드로 가는 길을 보인다 */
export function isFriendFeedUnavailableError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.FOLLOW_0906);
}

export function isCategoryTodoLimitError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_0811);
}

export function isRecurringCategoryTodoLimitError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_0813);
}

/** 반복 할 일 만들기의 거절 중 기능이 직접 안내하는 것. 반복 묶음 오류와 반복 할 일의 카테고리 한도다 */
export function isRecurringTodoRejection(error: unknown) {
  return isTodoSeriesFailure(error) || isRecurringCategoryTodoLimitError(error);
}

function isCategoryDeletedError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_CATEGORY_0851);
}

/** 저장이 거절됐을 때 다시 골라야 하는 칸 */
export type RejectedTodoField = 'categoryId' | 'repeat';

export function findRejectedTodoField(error: unknown): RejectedTodoField | null {
  if (isCategoryTodoLimitError(error) || isCategoryDeletedError(error)) {
    return 'categoryId';
  }
  // 반복이 만드는 회차가 카테고리 한도를 넘으면 카테고리가 아니라 기간을 줄인다
  if (
    isRecurringCategoryTodoLimitError(error) ||
    isRepeatRuleRejected(error) ||
    findTodoSeriesFailure(error) === 'limit'
  ) {
    return 'repeat';
  }
  return null;
}

interface TodoBatchRejection {
  /** 만들 수 없는 할 일의 순서(1부터) */
  position: number;
  isCategoryFull: boolean;
}

/** 여러 개를 한 번에 만들다 막힌 할 일. 서버는 하나도 만들지 않았다 */
export function findTodoBatchRejection(error: unknown): TodoBatchRejection | null {
  if (!isApiError(error) || !error.hasCode(ErrorCode.TODO_0848)) {
    return null;
  }
  const details = todoBatchLineRejectedErrorDetailsSchema.safeParse(error.details).data;
  if (details == null) {
    return null;
  }
  return {
    position: details.index + 1,
    isCategoryFull: details.code === ErrorCode.TODO_0811 || details.code === ErrorCode.TODO_0813,
  };
}

export function isTodoBatchRejection(error: unknown): boolean {
  return findTodoBatchRejection(error) != null;
}
