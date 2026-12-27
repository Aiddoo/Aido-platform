import type { Instant } from '@src/shared/date/instant';
import { instantToDate } from '@src/shared/date/native-date';
import { getNextLocalMidnight, toDateKey } from '@src/shared/date/zoned';

import { WidgetSnapshotPolicy, type WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { WidgetDay, WidgetDaysSnapshot } from '../schemas/widget-day-payload.schema';

interface WidgetTimelineClock {
  now: Instant;
  /** LocalDateProvider와 같은 기기 시간대 — 자정 경계를 이 시간대로 계산한다 */
  timezone: string;
}

interface WidgetTimelineSlot {
  date: Date;
  day: WidgetDay;
  status: WidgetSnapshotStatus;
}

// [지금: 오늘] → [다음 자정: 내일(없으면 stale)] → [그다음 자정: stale]이고 위젯이 앱 없이 자정에 넘긴다
export function toWidgetTimelineSlots(
  snapshot: WidgetDaysSnapshot,
  { now, timezone }: WidgetTimelineClock,
): WidgetTimelineSlot[] {
  const current = WidgetSnapshotPolicy.getDay(snapshot, toDateKey(now, timezone));
  const currentSlot: WidgetTimelineSlot = { date: instantToDate(now), ...current };
  if (current.status === 'loggedOut' || current.status === 'stale') {
    return [currentSlot];
  }

  const firstBoundary = getNextLocalMidnight(now, timezone);
  const nextDay = snapshot.days.find((day) => day.date === toDateKey(firstBoundary, timezone));
  if (nextDay == null) {
    return [currentSlot, { date: instantToDate(firstBoundary), day: current.day, status: 'stale' }];
  }

  return [
    currentSlot,
    { date: instantToDate(firstBoundary), day: nextDay, status: nextDay.state },
    {
      date: instantToDate(getNextLocalMidnight(firstBoundary, timezone)),
      day: nextDay,
      status: 'stale',
    },
  ];
}
