import type { DateKey } from '@src/shared/date/date-key';
import { z } from 'zod';

import { type WidgetSnapshotDay, widgetSnapshotDaySchema } from './widget-snapshot-day.model';

export type WidgetSnapshotStatus = WidgetSnapshotDay['state'] | 'stale';

/** 내일 day를 함께 두어 자정이 지나면 앱을 열기 전에도 새 날짜를 보인다 */
const widgetSnapshotSchema = z.object({
  days: z.union([
    z.tuple([widgetSnapshotDaySchema]),
    z.tuple([widgetSnapshotDaySchema, widgetSnapshotDaySchema]),
  ]),
});
export type WidgetSnapshot = z.infer<typeof widgetSnapshotSchema>;

interface WidgetDaySelection<Day extends WidgetSnapshotDay> {
  day: Day;
  status: WidgetSnapshotStatus;
}

export const WidgetSnapshotPolicy = {
  isLoggedOut(snapshot: WidgetSnapshot): boolean {
    return snapshot.days[0].state === 'loggedOut';
  },

  getDay<Snapshot extends WidgetSnapshot>(
    snapshot: Snapshot,
    todayLocalDate: DateKey,
  ): WidgetDaySelection<Snapshot['days'][number]> {
    const days: readonly Snapshot['days'][number][] = snapshot.days;
    const [firstDay] = snapshot.days;
    if (this.isLoggedOut(snapshot)) {
      return { day: firstDay, status: 'loggedOut' };
    }

    const today = days.find((day) => day.date === todayLocalDate);
    if (today == null) {
      return { day: firstDay, status: 'stale' };
    }
    return { day: today, status: today.state };
  },
};
