import type { Instant } from '@src/shared/date/instant';

import { toWidgetProps } from '../apis/widget-props.mapper';
import { toWidgetTimelineSlots } from '../apis/widget-timeline.mapper';
import { AIDO_CALENDAR_WIDGETS, AIDO_WIDGETS } from '../components/widgets';
import type { StoredWidgetSnapshot } from '../schemas/widget-snapshot-storage.schema';
import { getCalendarWidgetProps } from '../utils/calendar-widget.view-model';
import type { WidgetBridge, WidgetBridgePorts } from './widget-sync.service';

interface WidgetTimelinePorts extends WidgetBridgePorts {
  now: () => Instant;
  /** LocalDateProvider와 같은 기기 시간대. 자정 경계를 이 시간대로 계산한다 */
  readTimezone: (now: Instant) => string;
  appScheme: string;
}

export class WidgetTimelineService implements WidgetBridge {
  readonly #ports: WidgetTimelinePorts;

  constructor(ports: WidgetTimelinePorts) {
    this.#ports = ports;
  }

  writeSnapshot = async (snapshot: StoredWidgetSnapshot): Promise<void> => {
    const catImageUri = (await this.#ports.getCatImageUri()) ?? undefined;
    const now = this.#ports.now();
    const entries = toWidgetTimelineSlots(snapshot, {
      now,
      timezone: this.#ports.readTimezone(now),
    }).map(({ date, day, status }) => {
      const todayProps = toWidgetProps(day, status, this.#ports.appScheme);
      return {
        date,
        todayProps: { ...todayProps, catImageUri },
        calendarProps: { ...getCalendarWidgetProps(day, status, todayProps), catImageUri },
      };
    });

    for (const { widget } of AIDO_WIDGETS) {
      widget.updateTimeline(entries.map(({ date, todayProps }) => ({ date, props: todayProps })));
    }
    for (const { widget } of AIDO_CALENDAR_WIDGETS) {
      widget.updateTimeline(
        entries.map(({ date, calendarProps }) => ({ date, props: calendarProps })),
      );
    }
  };
}
