import { ErrorCode } from '@aido/api/errors';
import { isApiError } from '@src/shared/errors';

/** 이름 칸 오류. type은 그 칸 문구를 고르는 키다 */
export const DUPLICATE_NAME_FIELD_ERROR = { type: 'duplicateName' } as const;

export function isDuplicateCategoryNameError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.TODO_CATEGORY_0853);
}

/** 이름 칸에 보일 서버 오류 */
export function findCategoryNameFieldError(error: unknown) {
  return isDuplicateCategoryNameError(error) ? DUPLICATE_NAME_FIELD_ERROR : null;
}

/** 미리보기 뒤에 다른 기기에서 카테고리나 할 일이 바뀌어 서버가 지금 상태와 맞지 않는 삭제를 거절했다 */
export function isDeletionPreviewOutdatedError(error: unknown) {
  return (
    isApiError(error) &&
    (error.hasCode(ErrorCode.TODO_CATEGORY_0854) || error.hasCode(ErrorCode.TODO_CATEGORY_0855))
  );
}
