export const TODO_PRIORITIES = ["NONE", "HIGH", "MEDIUM", "LOW"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export const TODO_VISIBILITIES = ["PUBLIC", "PRIVATE"] as const;
export type TodoVisibility = (typeof TODO_VISIBILITIES)[number];

export const DAYS_OF_WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const TODO_REPEAT_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY"] as const;
export type TodoRepeatFrequency = (typeof TODO_REPEAT_FREQUENCIES)[number];

// oxlint-disable-next-line aido/time-constant-unit -- 시간 길이가 아니라 반복 주기 배수(1주·2주마다)다
export const TODO_REPEAT_INTERVALS = [1, 2] as const;
export type TodoRepeatInterval = (typeof TODO_REPEAT_INTERVALS)[number];

export const TODO_REPEAT_END_TYPES = ["NEVER", "UNTIL", "COUNT"] as const;

export const TODO_EDIT_SCOPES = ["THIS_ONLY", "THIS_AND_FOLLOWING", "ALL"] as const;
export type TodoEditScope = (typeof TODO_EDIT_SCOPES)[number];

/** 수정은 전체 범위가 없다. 첫 회차에서 이후를 고르면 전체를 고친 것과 같다. */
export const TODO_UPDATE_SCOPES = ["THIS_ONLY", "THIS_AND_FOLLOWING"] as const;
export type TodoUpdateScope = (typeof TODO_UPDATE_SCOPES)[number];

export const DAY_OF_WEEK_MAP: Record<DayOfWeek, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
} as const;

/** "평일"·"주말"로 고르는 요일 묶음. 앱 반복 피커와 서버의 말 해석이 같은 묶음을 쓴다. */
export const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI"] as const satisfies readonly DayOfWeek[];
export const WEEKEND_DAYS = ["SAT", "SUN"] as const satisfies readonly DayOfWeek[];

export const TODO_REMINDER_LIMITS = { MIN_MINUTES: 1, MAX_MINUTES: 120, MAX_COUNT: 2 } as const;
export const DEFAULT_TODO_REMINDER_MINUTES = [60, 10] as const;

export const TODO_LIMITS = {
  TITLE_MAX_LENGTH: 200, // 할 일 제목 최대 길이
  MAX_PER_CATEGORY: 300, // 카테고리당 최대 활성 투두 (모든 구독 동일)
} as const;

export const RECURRING_TODO_LIMITS = {
  MAX_DAYS_RANGE: 366,
} as const;

/** 반복 할 일 시스템 상한. 성능·안정성 한도라 등급과 상관없이 ADMIN에도 같다. */
export const TODO_SERIES_LIMITS = {
  MAX_ACTIVE_PER_USER: 30,
  /** 1.14.x 이하 앱이 쓰는 반복 생성 경로의 상한. 그 앱의 서버에 없던 거절이라 넉넉하게 두고, 그 앱의 활성 비율이 기준 아래면 지운다(compatibility.md) */
  MAX_ACTIVE_PER_USER_LEGACY: 300,
  MAX_COUNT: 365,
  VISIBLE_AHEAD_DAYS: 90,
} as const;

/** 매월 반복에서 이 날짜 이상은 31일이 없는 달에 말일로 당겨질 수 있다. */
export const TODO_REPEAT_MONTH_DAY_CLAMP_FROM = 29;

export const TODO_ITEM_LIMITS = {
  /** 투두당 최대 하위 항목 수 */
  MAX_PER_TODO: 20,
} as const;

/** 매월 반복의 날짜 범위. 없는 날짜의 달은 말일로 당긴다. */
export const TODO_REPEAT_MONTH_DAY_MAX = 31;

/** 어떤 반복 규칙이든 다음 회차가 이 안에 있다(격주는 3주, 매월은 말일 보정 포함 2달). 서버·앱 회차 계산이 같은 값을 쓴다. */
export const TODO_REPEAT_OCCURRENCE_SEARCH_DAYS = 62;

export const TODAY_SUMMARY_TOP_TODOS_MAX = 10;

export const TODO_SEARCH_LIMITS = {
  /** 앞뒤 공백을 지운 검색어 길이 */
  TERM_MAX_LENGTH: 100,
} as const;

/** 위젯 요약에 싣는 할 일 순서. 고르지 않으면 카테고리 순서다 */
export const TODO_SUMMARY_SORTS = ["CATEGORY", "SCHEDULED_TIME"] as const;
export type TodoSummarySort = (typeof TODO_SUMMARY_SORTS)[number];

/** 검색 결과 순서. 고르지 않으면 최근에 만든 순서다 */
export const TODO_SEARCH_SORTS = ["LATEST", "SCHEDULED_DATE"] as const;
export type TodoSearchSort = (typeof TODO_SEARCH_SORTS)[number];

export const TODO_SCHEDULES_LIMITS = {
  /** 한 번에 일정을 옮기는 할 일 수 */
  MAX_TODOS: 200,
} as const;

export const TODO_BATCH_LIMITS = {
  /** 일괄 만들기 한 번에 담는 할 일(줄) 수. 반복 할 일도 한 줄이다 */
  MAX_TODOS: 10,
} as const;

export const TODO_PAGE_SIZE = {
  DEFAULT: 20,
  MAX: 200,
} as const;
