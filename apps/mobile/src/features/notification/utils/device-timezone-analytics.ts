import type { TimezoneOffsetBucket } from '@src/shared/analytics/schemas/notification-analytics-payload.schema';
import { MINUTES_PER_HOUR } from '@src/shared/constants/time-units';

import type { DeviceTimezoneChange } from '../domains/device-timezone.model';

/** 측정 전용. 시간대 이름 대신 바뀐 폭만 보낸다 */
export function getTimezoneOffsetBucket({
  previous,
  current,
}: DeviceTimezoneChange): TimezoneOffsetBucket {
  const hours = Math.abs(current.offsetMinutes - previous.offsetMinutes) / MINUTES_PER_HOUR;
  if (hours === 0) {
    return 'same';
  }
  if (hours < 3) {
    return 'under_3h';
  }
  return hours < 8 ? '3h_to_8h' : '8h_plus';
}
