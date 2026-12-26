import type { WidgetStrings } from '../schemas/widget-day-payload.schema';

/** 위젯 문구를 굽는 최소 번역 함수. i18next `t`가 그대로 만족한다 */
export type WidgetTranslateFn = (
  key:
    | 'widget:progress.streak'
    | 'widget:progress.remaining'
    | 'widget:progress.remainingShort'
    | 'widget:calendar.allDone'
    | 'widget:calendar.empty'
    | 'widget:calendar.completeDays'
    | 'widget:year.count'
    | 'widget:year.caption'
    | 'widget:actions.addTodo'
    | `widget:state.${'allDone' | 'empty' | 'loggedOut' | 'stale'}.${'title' | 'cta' | 'short'}`,
  params?: Record<string, string | number>,
) => string;

interface WidgetStringCounts {
  currentStreak: number;
  yearCompleteDays: number;
}

export function getWidgetStrings(
  t: WidgetTranslateFn,
  { currentStreak, yearCompleteDays }: WidgetStringCounts,
): WidgetStrings {
  const getNotice = (kind: 'allDone' | 'empty' | 'loggedOut' | 'stale') => ({
    title: t(`widget:state.${kind}.title`),
    cta: t(`widget:state.${kind}.cta`),
    short: t(`widget:state.${kind}.short`),
  });

  return {
    addTodo: t('widget:actions.addTodo'),
    remaining: t('widget:progress.remaining', { remaining: '{count}' }),
    remainingShort: t('widget:progress.remainingShort'),
    streak: t('widget:progress.streak', { count: currentStreak }),
    allDone: getNotice('allDone'),
    empty: getNotice('empty'),
    loggedOut: getNotice('loggedOut'),
    stale: getNotice('stale'),
    calendar: {
      allDone: t('widget:calendar.allDone'),
      empty: t('widget:calendar.empty'),
      completeDays: t('widget:calendar.completeDays', { days: '{count}' }),
    },
    year: {
      count: t('widget:year.count', { count: yearCompleteDays }),
      caption: t('widget:year.caption'),
    },
  };
}
