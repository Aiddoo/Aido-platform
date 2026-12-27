import { useTranslation } from '@src/shared/i18n';
import { formatTodoCount } from '@src/shared/utils/number-format';

interface GroupCount {
  completedCount: number;
  totalCount: number;
}

/** 카테고리 머리 끝의 "끝낸 수/전체". 모두 끝냈으면 수 대신 말로 적는다 */
export function useFormatGroupCount() {
  const { t } = useTranslation('todo');

  return ({ completedCount, totalCount }: GroupCount): string =>
    completedCount === totalCount
      ? t('list.allDone')
      : t('list.categoryCount', {
          completed: formatTodoCount(completedCount),
          total: formatTodoCount(totalCount),
        });
}
