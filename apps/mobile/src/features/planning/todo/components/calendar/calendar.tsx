import { ANIMATION } from '@src/shared/constants/animation';
import { type DateKey, isSameMonthDateKey } from '@src/shared/date/date-key';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, QueryErrorFallback, usePaneColumns, VStack } from '@src/shared/ui';
import { type ReactNode, useDeferredValue, useEffect } from 'react';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { match, P } from 'ts-pattern';

import type { CalendarView } from '../../schemas/calendar-view-mode-storage.schema';
import { CALENDAR_ROW_METRICS } from '../../utils/calendar-grid.geometry';
import { getCalendarPageKey, getCalendarPageWeekCount } from '../../utils/calendar-grid.view-model';
import { getCalendarYearLayout } from '../../utils/calendar-year.geometry';
import { CalendarGrid, type CalendarGridPage } from './calendar-grid';
import { CalendarMonthPager } from './calendar-month-pager';
import { CalendarTitleBar } from './calendar-title-bar';
import { CalendarWeekPager } from './calendar-week-pager';
import { type CalendarYearPage, CalendarYearPager } from './calendar-year-pager';
import { WeekdayRow } from './weekday-row';

const PAGER_HEIGHT_TIMING = {
  duration: ANIMATION.durationMs.normal,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

type CalendarPage = CalendarGridPage | CalendarYearPage;

interface CalendarProps {
  value: DateKey;
  onChange: (value: DateKey) => void;
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  /** 고를 수 있는 보기 */
  views: readonly CalendarView[];
  /** 한 쪽을 그린다. 누구의 완료 기록을 읽을지는 쓰는 쪽이 정한다. 없으면 표시 없는 달력이다 */
  children?: (page: CalendarPage) => ReactNode;
  /** 보기 전환 탭에 붙는 처음 안내 */
  viewTabsHint?: ReactNode;
  status?: ReactNode;
}

/** 주·월은 밀어서, 한 해는 제목 줄로 넘기는 달력. 고른 날과 보기만 알고 주소·조회·친구는 모른다 */
export function Calendar({
  value,
  onChange,
  view,
  onViewChange,
  views,
  children = renderPlainPage,
  viewTabsHint,
  status,
}: CalendarProps) {
  const todayKey = useTodayKey();
  const [pageWidth, handlePagerLayout] = useCalendarPageWidth();
  const pagerHeight = useCalendarPagerHeight({ view, value, pageWidth });

  // 달을 눌렀는데 한 주만 보이면 어디인지 몰라, 주 보기를 쓰던 사람도 그 달 전체를 본다. 이번 달은 오늘을 고른다
  const openMonth = (monthKey: DateKey) => {
    onChange(isSameMonthDateKey(monthKey, todayKey) ? todayKey : monthKey);
    onViewChange('month');
  };

  return (
    <VStack className="bg-background">
      <CalendarTitleBar
        value={value}
        onChange={onChange}
        view={view}
        onViewChange={onViewChange}
        views={views}
        viewTabsHint={viewTabsHint}
      />

      {view !== 'year' && <WeekdayRow />}

      <CalendarHeightTransition height={pagerHeight}>
        {/* 높이가 바뀌는 바깥이 아니라 내용에서 재어 애니메이션 동안 layout 이벤트가 이어지지 않는다 */}
        <Box onLayout={handlePagerLayout}>
          {match(view)
            .with('week', () => (
              <CalendarWeekPager value={value} onChange={onChange} pageWidth={pageWidth}>
                {children}
              </CalendarWeekPager>
            ))
            .with('month', () => (
              <CalendarMonthPager value={value} onChange={onChange} pageWidth={pageWidth}>
                {children}
              </CalendarMonthPager>
            ))
            .with('year', (viewMode) =>
              children({ viewMode, value, pageWidth, onMonthPress: openMonth }),
            )
            .exhaustive()}
        </Box>
      </CalendarHeightTransition>
      {status != null && <Box className="px-4 pt-2">{status}</Box>}
    </VStack>
  );
}

function renderPlainPage(page: CalendarPage) {
  return match(page)
    .with({ viewMode: P.union('week', 'month') }, (gridPage) => <CalendarGrid {...gridPage} />)
    .with({ viewMode: 'year' }, (yearPage) => <CalendarYearPager {...yearPage} />)
    .exhaustive();
}

function CalendarError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(['todo', 'common']);

  return (
    <QueryErrorFallback.Inline
      message={t('todo:calendar.loadFailed')}
      messageProps={{ size: 'e1' }}
      reset={onRetry}
      className="py-1"
    />
  );
}
Calendar.Error = CalendarError;

/** 주·월을 바꿔도 다시 재지 않도록 달력이 쪽 너비를 잰다. 재기 전에는 목록 pane 폭으로 어림해 첫 프레임부터 7칸이 맞는다 */
function useCalendarPageWidth() {
  const { primaryWidth } = usePaneColumns();
  const insets = useSafeAreaInsets();
  const [measuredSize, handleLayout] = useLayoutSize();
  const measuredWidth = measuredSize?.width;

  // 창을 끌거나 사이드바를 여닫는 동안 폭이 연달아 바뀐다. 쪽 목록은 폭마다 새로 만들어 무거워 다른 그리기를 막지 않게 미룬다
  const pageWidth = useDeferredValue(measuredWidth ?? primaryWidth - insets.left - insets.right);

  return [pageWidth, handleLayout] as const;
}

interface CalendarPagerHeightInput {
  view: CalendarView;
  value: DateKey;
  pageWidth: number;
}

/** 기록을 기다리지 않고 날짜와 폭만으로 정해, 받기 전과 뒤의 높이가 같다. 월 보기는 그 달이 걸친 주만큼이다 */
function useCalendarPagerHeight({ view, value, pageWidth }: CalendarPagerHeightInput): number {
  const fontScaleRatio = useFontScaleRatio();

  return match(view)
    .with('year', () => getCalendarYearLayout({ pageWidth, fontScaleRatio }).height)
    .with(
      P.union('week', 'month'),
      (viewMode) =>
        CALENDAR_ROW_METRICS[viewMode].height *
        getCalendarPageWeekCount(viewMode, getCalendarPageKey(viewMode, value)),
    )
    .exhaustive();
}

interface CalendarHeightTransitionProps {
  height: number;
  children: ReactNode;
}

// 아래 피드가 따라와야 해 transform 대신 높이를 UI 스레드에서 움직이는 모션 규칙의 예외다(ui.md 모션)
function CalendarHeightTransition({ height, children }: CalendarHeightTransitionProps) {
  const animatedHeight = useSharedValue(height);

  useEffect(() => {
    animatedHeight.set(withTiming(height, PAGER_HEIGHT_TIMING));
  }, [height, animatedHeight]);

  const animatedStyle = useAnimatedStyle(() => ({ height: animatedHeight.get() }));

  return <Animated.View style={[{ overflow: 'hidden' }, animatedStyle]}>{children}</Animated.View>;
}
