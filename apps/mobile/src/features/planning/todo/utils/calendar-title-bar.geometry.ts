export type CalendarTitleBarLayout = 'inline' | 'stacked';

/** 다른 해의 제목이 한 줄에 조금 넘칠 때 글자를 줄이는 한도 */
export const YEAR_TITLE_MIN_SCALE = 0.8;

interface CalendarTitleBarWidths {
  availableWidth: number;
  gap: number;
  /** 올해 제목 가운데 가장 넓은 폭 */
  titleWidth: number;
  /** 연도가 붙는 다른 해 제목 가운데 가장 넓은 폭. 한도까지 줄여도 된다 */
  yearTitleWidth: number;
  todayChipWidth: number;
  viewModeTabsWidth: number;
  navigationWidth: number;
}

/** 가장 넓은 제목과 '오늘'·보기 전환·이동이 한 줄에 들어가면 한 줄, 아니면 제목 줄과 버튼 줄로 나눈다 */
export function getCalendarTitleBarLayout({
  availableWidth,
  gap,
  titleWidth,
  yearTitleWidth,
  todayChipWidth,
  viewModeTabsWidth,
  navigationWidth,
}: CalendarTitleBarWidths): CalendarTitleBarLayout {
  const widestTitleWidth = Math.max(titleWidth, yearTitleWidth * YEAR_TITLE_MIN_SCALE);
  const inlineWidth =
    widestTitleWidth + gap + todayChipWidth + gap + viewModeTabsWidth + navigationWidth;
  return inlineWidth <= availableWidth ? 'inline' : 'stacked';
}
