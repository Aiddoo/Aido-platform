import {
  ErrorCode,
  todoSeriesLimitErrorDetailsSchema,
  todoSeriesRuleErrorDetailsSchema,
} from '@aido/api/errors';
import { isApiError } from '@src/shared/errors';
import { match, P } from 'ts-pattern';

export type TodoSeriesFailure =
  | 'not-found'
  | 'limit'
  | 'no-dates'
  | 'not-repeating'
  | 'invalid'
  | 'too-many-past'
  | 'category-full'
  | 'ended';

export function findTodoSeriesFailure(error: unknown): TodoSeriesFailure | null {
  if (!isApiError(error)) {
    return null;
  }
  return (
    match(error.code)
      .returnType<TodoSeriesFailure | null>()
      .with(ErrorCode.TODO_0841, () => 'not-found')
      .with(ErrorCode.TODO_0842, () => 'limit')
      .with(ErrorCode.TODO_0843, () => 'no-dates')
      .with(ErrorCode.TODO_0844, () => 'not-repeating')
      .with(ErrorCode.TODO_0845, () =>
        todoSeriesRuleErrorDetailsSchema.safeParse(error.details).data?.field === 'startDate'
          ? 'too-many-past'
          : 'invalid',
      )
      // 이후 회차까지 옮길 때 대상 카테고리가 가득 찬 경우도 여기로 온다
      .with(ErrorCode.TODO_0811, () => 'category-full')
      .with(ErrorCode.TODO_0846, () => 'ended')
      .with(P.string, () => null)
      .exhaustive()
  );
}

/** 반복 묶음 오류. 회차·한도별 안내 토스트로 보인다 */
export function isTodoSeriesFailure(error: unknown): boolean {
  return findTodoSeriesFailure(error) != null;
}

// 한도 거절(TODO_0842)은 서버가 상세에 limit을 항상 싣는다. 다른 실패는 문구가 한도를 쓰지 않는다
export function findTodoSeriesLimit(error: unknown): number | null {
  if (!isApiError(error)) {
    return null;
  }
  return todoSeriesLimitErrorDetailsSchema.safeParse(error.details).data?.limit ?? null;
}

/** 고른 반복 규칙을 서버가 거절해 규칙을 다시 골라야 한다 */
export function isRepeatRuleRejected(error: unknown): boolean {
  const failure = findTodoSeriesFailure(error);
  return failure === 'no-dates' || failure === 'invalid' || failure === 'too-many-past';
}

/** 묶음이 지워지거나 풀리거나 끝나 앱이 가진 할 일이 낡았다 */
export function isTodoSeriesOutdated(failure: TodoSeriesFailure): boolean {
  return failure === 'not-found' || failure === 'not-repeating' || failure === 'ended';
}
