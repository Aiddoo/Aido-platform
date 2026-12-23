import type { DateKey } from '@src/shared/date/date-key';

interface TodoDraftOpening {
  /** 작성 창을 연 날 */
  openedDate: DateKey;
  todayKey: DateKey;
}

// 이어 쓰는 초안이 놓일 날. 초안의 날짜가 지났거나 오늘이 아닌 날을 보다 열었으면 연 날이고, 아니면 초안의 날짜 그대로다
export function getResumedStartDate(
  draftStartDate: DateKey,
  { openedDate, todayKey }: TodoDraftOpening,
): DateKey {
  return draftStartDate < todayKey || openedDate !== todayKey ? openedDate : draftStartDate;
}
