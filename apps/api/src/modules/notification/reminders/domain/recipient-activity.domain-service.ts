import {
  RECENTLY_USED_MINUTES,
  RECIPIENT_ACTIVITY_MAX_DAYS,
} from "./recipient-activity.constants.js";
import { localDayRangeAcross, localDaysSince } from "./reminder-day.domain-service.js";

export interface RecipientActivity {
  /** 앱을 연 적이 없으면 null이고 가입한 때를 마지막 활동으로 본다 */
  readonly lastActiveAt: Temporal.Instant | null;
  readonly createdAt: Temporal.Instant;
  readonly timezone: string;
}

/** 쉬는 중 · 처음 · 쓰는 중 · 뜸해짐 */
type RecipientActivityState = "resting" | "new" | "active" | "fading";

export interface RecipientActivityStatus {
  readonly state: RecipientActivityState;
  readonly daysSinceLastUse: number;
}

/** 자동 알림이 함께 쓰는 유저 상태. 위에서부터 먼저 맞는 하나다 */
export function recipientActivityStatusOf(
  { lastActiveAt, createdAt, timezone }: RecipientActivity,
  today: Temporal.PlainDate,
): RecipientActivityStatus {
  const daysSinceLastUse = localDaysSince(lastActiveAt ?? createdAt, today, timezone);
  if (daysSinceLastUse > RECIPIENT_ACTIVITY_MAX_DAYS.FADING_AFTER_LAST_USE) {
    return { state: "resting", daysSinceLastUse };
  }
  if (localDaysSince(createdAt, today, timezone) <= RECIPIENT_ACTIVITY_MAX_DAYS.NEW_AFTER_JOINED) {
    return { state: "new", daysSinceLastUse };
  }
  return {
    state:
      daysSinceLastUse <= RECIPIENT_ACTIVITY_MAX_DAYS.ACTIVE_AFTER_LAST_USE ? "active" : "fading",
    daysSinceLastUse,
  };
}

/** 후보를 고르는 SQL이 쓰는 마지막 활동 범위 [since, until). 시간대 묶음을 모두 덮어 넓으므로 읽은 뒤 사람마다 상태로 거른다 */
export interface LastUseRange {
  readonly since: Temporal.Instant;
  readonly until: Temporal.Instant;
}

export function lastUseRangeWithin(
  timezones: readonly string[],
  today: Temporal.PlainDate,
  days: { readonly min: number; readonly max: number },
): LastUseRange | null {
  return localDayRangeAcross(
    timezones,
    today.subtract({ days: days.max }),
    today.subtract({ days: days.min }).add({ days: 1 }),
  );
}

/** 방금 앱을 쓴 사람인가. 활동 시각은 한 시간에 한 번만 남으므로 마지막으로 남은 시각을 기준으로 본다 */
export function hasUsedAppRecently(
  lastActiveAt: Temporal.Instant | null,
  now: Temporal.Instant,
): boolean {
  return (
    lastActiveAt != null &&
    Temporal.Instant.compare(lastActiveAt, now.subtract({ minutes: RECENTLY_USED_MINUTES })) > 0
  );
}
