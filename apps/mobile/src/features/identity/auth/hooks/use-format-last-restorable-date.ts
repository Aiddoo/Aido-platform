import { formatDateLabel } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';

import { getLastRestorableAt } from '../domains/account-deletion.model';

/** 지금 탈퇴하면 언제까지 되돌릴 수 있는지 사용자 시간대의 날짜로 쓴다. 지금은 부르는 쪽이 넘긴다(화면은 분 시계, 누름은 누른 순간) */
export function useFormatLastRestorableDate() {
  const dateFormatContext = useDateFormatContext();

  return (deletedAt: Instant): string =>
    formatDateLabel(getLastRestorableAt(deletedAt), 'monthDayYear', dateFormatContext);
}
