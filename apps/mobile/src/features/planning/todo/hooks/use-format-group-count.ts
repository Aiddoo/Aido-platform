import { useTranslation } from '@src/shared/i18n';
import { formatCappedCount } from '@src/shared/utils/number-format';

/** 넘으면 "999+"라 카테고리 이름이 밀리지 않는다 */
const MAX_SHOWN_COUNT = 999;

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
          completed: formatCappedCount(completedCount, MAX_SHOWN_COUNT),
          total: formatCappedCount(totalCount, MAX_SHOWN_COUNT),
        });
}
