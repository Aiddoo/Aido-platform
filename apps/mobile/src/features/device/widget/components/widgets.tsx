import type {
  CalendarWidgetProps,
  TodayWidgetProps,
  YearWidgetProps,
} from '../schemas/widget-props-payload.schema';

interface WidgetTimeline<Props> {
  updateTimeline: (entries: { date: Date; props: Props }[]) => void;
}

/** 홈 화면 위젯이 없는 플랫폼(web)에서는 쓰기를 버린다. iOS·Android는 플랫폼 파일이 같은 모양으로 내보낸다 */
export const AIDO_WIDGETS: {
  today: WidgetTimeline<TodayWidgetProps>;
  calendar: WidgetTimeline<CalendarWidgetProps>;
  year: WidgetTimeline<YearWidgetProps>;
} = {
  today: { updateTimeline: () => {} },
  calendar: { updateTimeline: () => {} },
  year: { updateTimeline: () => {} },
};
