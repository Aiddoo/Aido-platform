import {
  EVENING_REMINDER_HOUR_RANGE,
  MORNING_REMINDER_HOUR_RANGE,
  WEATHER_HOUR_RANGE,
} from '@aido/api/vocabulary';
import { SECOND_MS } from '@src/shared/constants/time-units';

import type { PushPermissionStep } from '../domains/push-permission.model';

/** 진입 대기로 스플래시를 잡아 두는 상한. 판정이 어떻게 끝나든 스플래시에 갇히지 않게 한다 */
export const NOTIFICATION_ENTRY_HOLD_MAX_MS = 3 * SECOND_MS;

/** 요청 하나의 제한 시간만큼 기다리고, 오프라인에 멈춘 조회에 합류했으면 이 시간에 끝내 나중에 완료를 보내지 않는다 */
export const TODO_REMINDER_DETAILS_WAIT_MS = 10 * SECOND_MS;

/** Android는 뒤에 있는 앱의 연결을 막아 앞에 온 직후 잠깐 오프라인으로 보인다. 에뮬레이터에서 풀리기까지 2.4초가 걸린 적이 있다 */
export const TODO_REMINDER_RECONNECT_WAIT_MS = 5 * SECOND_MS;

/** 페이로드에 수신자 ID가 없어 읽음의 403·404가 다른 계정 알림을 막는 유일한 방어다(Release 측정 전 초깃값) */
export const NOTIFICATION_READ_BUDGET_MS = 800;

export const SETTINGS_TIME_RANGE = {
  morning: {
    minimum: { hour: MORNING_REMINDER_HOUR_RANGE.MIN, minute: 0 },
    maximum: { hour: MORNING_REMINDER_HOUR_RANGE.MAX, minute: 59 },
  },
  evening: {
    minimum: { hour: EVENING_REMINDER_HOUR_RANGE.MIN, minute: 0 },
    maximum: { hour: EVENING_REMINDER_HOUR_RANGE.MAX, minute: 59 },
  },
  weather: {
    minimum: { hour: WEATHER_HOUR_RANGE.MIN, minute: 0 },
    maximum: { hour: WEATHER_HOUR_RANGE.MAX, minute: 59 },
  },
} as const;

export const PUSH_PERMISSION_STEP = {
  ASK: 'ASK',
  REQUEST_SYSTEM: 'REQUEST_SYSTEM',
  OPEN_SETTINGS: 'OPEN_SETTINGS',
  ENABLE_IN_APP: 'ENABLE_IN_APP',
  NONE: 'NONE',
} as const satisfies { [Step in PushPermissionStep]: Step };
