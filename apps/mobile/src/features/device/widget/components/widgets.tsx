import type { Widget } from 'expo-widgets';

import type { CalendarWidgetProps } from '../schemas/calendar-widget-props-payload.schema';
import type { WidgetProps } from '../schemas/widget-props-payload.schema';

export const AIDO_WIDGETS: readonly { widget: Widget<WidgetProps> }[] = [];
export const AIDO_CALENDAR_WIDGETS: readonly { widget: Widget<CalendarWidgetProps> }[] = [];
