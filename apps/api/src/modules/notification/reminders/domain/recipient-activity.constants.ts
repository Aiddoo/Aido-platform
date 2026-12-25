/** 날짜는 모두 받는 사람 시간대의 달력으로 세고, 이 날까지 포함한다 */
export const RECIPIENT_ACTIVITY_MAX_DAYS = {
  /** 가입 뒤 이 날까지 처음이다 */
  NEW_AFTER_JOINED: 7,
  /** 마지막 활동 뒤 이 날까지 쓰는 중이다 */
  ACTIVE_AFTER_LAST_USE: 3,
  /** 마지막 활동 뒤 이 날까지 뜸해짐이고, 다음 날부터 쉬는 중이다 */
  FADING_AFTER_LAST_USE: 7,
  /** 날씨는 앱을 열지 않아도 쓸모가 있어 마지막 활동 뒤 이 날까지 보낸다 */
  WEATHER_AFTER_LAST_USE: 30,
} as const;

/** 쉬는 중이 된 첫날. 이날 아침 한 번 쉼 안내를 보낸다 */
export const RESTING_FIRST_DAY = RECIPIENT_ACTIVITY_MAX_DAYS.FADING_AFTER_LAST_USE + 1;

/** 할 일이 빈 날 아침 알림을 보내는, 마지막 활동 뒤 날수 */
export const EMPTY_MORNING_DAYS: readonly number[] = [1, 3];

/** 보내는 시각 앞 이 시간 안에 앱을 썼으면 아침·저녁 알림을 건너뛴다 */
export const RECENTLY_USED_MINUTES = 30;

/** 날씨 위치 안내는 아침·저녁을 합쳐 이 날수마다 한 번이다. 알림 보관 기간보다 짧아야 알림 행으로 판단할 수 있다 */
export const WEATHER_LOCATION_NOTICE_INTERVAL_DAYS = 30;

/** 쉬는 사람에게 권유를 보내는, 마지막 활동 뒤 날수. 마지막 날이 지나면 더 보내지 않는다 */
export const WINBACK_DAYS = { FIRST: 14, LAST: 30 } as const;
