export type CalendarTitleBarLayout = 'inline' | 'stacked';

interface CalendarTitleBarWidths {
  availableWidth: number;
  gap: number;
  widestHeadingWidth: number;
  viewModeTabsWidth: number;
  navigationWidth: number;
}

/** 가장 넓은 머리(제목과 '오늘')·보기 전환·이동이 한 줄에 들어가면 한 줄, 아니면 제목 줄과 버튼 줄로 나눈다 */
export function getCalendarTitleBarLayout({
  availableWidth,
  gap,
  widestHeadingWidth,
  viewModeTabsWidth,
  navigationWidth,
}: CalendarTitleBarWidths): CalendarTitleBarLayout {
  const inlineWidth = widestHeadingWidth + gap + viewModeTabsWidth + navigationWidth;
  return inlineWidth <= availableWidth ? 'inline' : 'stacked';
}
