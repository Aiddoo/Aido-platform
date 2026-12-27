import { DAY_OF_WEEK_MAP } from '@aido/api/vocabulary';
import type { DateKey } from '@src/shared/date/date-key';
import type { TextColor } from '@src/shared/ui';

export type CalendarDayType = 'selected' | 'today' | 'sunday' | 'saturday' | 'default';

interface DayTypeInput {
  /** 매월 며칠처럼 요일이 없는 칸은 비운다 */
  dayOfWeek?: number | null;
  isSelected: boolean;
  isToday: boolean;
}

/** 피커 칸의 글자색. 오늘이 주말 색보다 앞선다 */
export function getPickerDayType({
  dayOfWeek,
  isSelected,
  isToday,
}: DayTypeInput): CalendarDayType {
  if (isSelected) {
    return 'selected';
  }
  if (isToday) {
    return 'today';
  }
  if (dayOfWeek === DAY_OF_WEEK_MAP.SUN) {
    return 'sunday';
  }
  if (dayOfWeek === DAY_OF_WEEK_MAP.SAT) {
    return 'saturday';
  }
  return 'default';
}

interface MonthViewDayInput {
  dateKey: DateKey;
  /** 쪽을 만들 때 한 번 구한 요일 */
  dayOfWeek: number;
  selectedDateKey: DateKey;
  todayKey: DateKey;
}

/** 피드 달력 칸의 선택·오늘·글자색. 날짜 키만 비교해 칸마다 날짜를 다시 읽지 않는다 */
export function getMonthViewDayState({
  dateKey,
  dayOfWeek,
  selectedDateKey,
  todayKey,
}: MonthViewDayInput) {
  const isSelected = dateKey === selectedDateKey;
  const isToday = dateKey === todayKey;

  return {
    isSelected,
    isToday,
    // 피드 달력은 오늘을 고리로 알려 글자색은 그 요일의 색 그대로다
    dayType: getPickerDayType({ dayOfWeek, isSelected, isToday: false }),
  };
}

export const DAY_TYPE_COLOR = {
  selected: 'onAccent',
  today: 'accent',
  sunday: 'danger',
  saturday: 'info',
  default: 'default',
} as const satisfies Record<CalendarDayType, TextColor>;
