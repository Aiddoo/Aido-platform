import type { Instant } from '@src/shared/date/instant';

import { toTodayWidgetProps } from '../apis/today-widget-props.mapper';
import { toWidgetTimelineSlots } from '../apis/widget-timeline.mapper';
import { AIDO_WIDGETS } from '../components/widgets';
import type { WidgetDaysSnapshot } from '../schemas/widget-day-payload.schema';
import type { YearWidgetProps } from '../schemas/widget-props-payload.schema';
import { getCalendarWidgetProps } from '../utils/calendar-widget.view-model';
import { getYearWidgetView, type YearWidgetView } from '../utils/year-widget.view-model';
import type { WidgetBridge } from './widget-sync.service';

/** 위젯이 읽을 수 있는 폴더의 그림. 만들지 못하면 null이고 위젯은 그림 없이 그린다 */
export interface WidgetImages {
  getCatUri: () => Promise<string | null>;
  getDotsUri: (drawing: { cells: readonly number[]; shape: 'dot' | 'ring' }) => string | null;
  /** 지금 쓰는 점 그림만 남긴다 */
  removeUnusedDots: (usedUris: readonly string[]) => void;
}

interface WidgetTimelinePorts {
  now: () => Instant;
  /** LocalDateProvider와 같은 기기 시간대. 자정 경계를 이 시간대로 계산한다 */
  readTimezone: (now: Instant) => string;
  appScheme: string;
  images: WidgetImages;
}

export class WidgetTimelineService implements WidgetBridge {
  readonly #ports: WidgetTimelinePorts;

  constructor(ports: WidgetTimelinePorts) {
    this.#ports = ports;
  }

  writeSnapshot = async (snapshot: WidgetDaysSnapshot): Promise<void> => {
    const { images, appScheme } = this.#ports;
    const catImageUri = (await images.getCatUri()) ?? undefined;
    const now = this.#ports.now();
    const slots = toWidgetTimelineSlots(snapshot, {
      now,
      timezone: this.#ports.readTimezone(now),
    });

    AIDO_WIDGETS.today.updateTimeline(
      slots.map(({ date, day, status }) => ({
        date,
        props: { ...toTodayWidgetProps(day, status, appScheme), catImageUri },
      })),
    );
    AIDO_WIDGETS.calendar.updateTimeline(
      slots.map(({ date, day, status }) => ({
        date,
        props: { ...getCalendarWidgetProps(day, status, appScheme), catImageUri },
      })),
    );

    const yearEntries = slots.flatMap(({ date, day, status }) => {
      const view = getYearWidgetView(day, status, appScheme);
      return view == null ? [] : [{ date, props: { ...this.#drawYear(view), catImageUri } }];
    });
    // 한 해 기록을 아직 받지 못했으면 앞서 쓴 그림을 그대로 둔다
    if (yearEntries.length < slots.length) {
      return;
    }
    AIDO_WIDGETS.year.updateTimeline(yearEntries);
    images.removeUnusedDots(
      yearEntries.flatMap(({ props }) =>
        props.months.flatMap(({ dots }) => dots.map(({ uri }) => uri)),
      ),
    );
  };

  #drawYear = ({ months, ...view }: YearWidgetView): YearWidgetProps => ({
    ...view,
    months: months.map(({ layers, ...month }) => ({
      ...month,
      dots: layers.flatMap(({ tone, cells }) => {
        const uri = this.#ports.images.getDotsUri({
          cells,
          shape: tone === 'today' ? 'ring' : 'dot',
        });
        return uri == null ? [] : [{ tone, uri }];
      }),
    })),
  });
}
