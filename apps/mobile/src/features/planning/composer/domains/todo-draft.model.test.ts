import { createDateKey } from '@src/testing/date-key';

import { getResumedStartDate } from './todo-draft.model';

const YESTERDAY = createDateKey('2026-12-20');
const TODAY = createDateKey('2026-12-21');
const TOMORROW = createDateKey('2026-12-22');
const NEXT_WEEK = createDateKey('2026-12-28');

describe('getResumedStartDate', () => {
  it.each([
    { name: '어제까지의 초안은 연 날로 옮긴다', draft: YESTERDAY, opened: TODAY, expected: TODAY },
    { name: '오늘 초안은 그대로 둔다', draft: TODAY, opened: TODAY, expected: TODAY },
    {
      name: '오늘 열었으면 앞날로 잡은 초안은 그대로 둔다',
      draft: TOMORROW,
      opened: TODAY,
      expected: TOMORROW,
    },
    {
      name: '다른 날을 보다 열었으면 앞날로 잡은 초안도 보던 날로 옮긴다',
      draft: TOMORROW,
      opened: NEXT_WEEK,
      expected: NEXT_WEEK,
    },
    {
      name: '지난 날을 보다 열었으면 오늘 초안도 보던 날로 옮긴다',
      draft: TODAY,
      opened: YESTERDAY,
      expected: YESTERDAY,
    },
    {
      name: '초안과 같은 날을 보다 열었으면 날짜가 바뀌지 않는다',
      draft: TOMORROW,
      opened: TOMORROW,
      expected: TOMORROW,
    },
  ])('$name', ({ draft, opened, expected }) => {
    // When
    const startDate = getResumedStartDate(draft, { openedDate: opened, todayKey: TODAY });

    // Then
    expect(startDate).toBe(expected);
  });
});
