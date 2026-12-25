import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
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

import { useCalendarView } from '../../hooks/use-calendar-view';
import { useFeedDateKey } from '../../hooks/use-feed-params';
import type { CalendarView } from '../../schemas/feed-params.schema';
import { CALENDAR_ROW_METRICS } from '../../utils/calendar-grid.geometry';
import { getCalendarPageKey, getCalendarPageWeekCount } from '../../utils/calendar-grid.view-model';
import { getCalendarYearLayout } from '../../utils/calendar-year.geometry';
import { CalendarGrid, type CalendarPageProps } from './calendar-grid';
import { CalendarMonthPager } from './calendar-month-pager';
import { CalendarTitleBar } from './calendar-title-bar';
import { CalendarWeekPager } from './calendar-week-pager';
import { CalendarYearPager } from './calendar-year-pager';
import { WeekdayRow } from './weekday-row';

const PAGER_HEIGHT_TIMING = {
  duration: ANIMATION.durationMs.normal,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

interface CalendarProps {
  /** 주나 달 한 쪽. 넘기는 일은 같고 읽는 기록만 달라 내 달력과 친구 달력이 여기서 나뉜다. 없으면 표시 없는 달력이다 */
  children?: (page: CalendarPageProps) => ReactNode;
  /** 보기 전환 탭에 붙는 처음 안내 */
  viewTabsHint?: ReactNode;
  status?: ReactNode;
}

export function Calendar({ children = renderPlainPage, viewTabsHint, status }: CalendarProps) {
  const [view] = useCalendarView();
  const [pageWidth, handlePagerLayout] = useCalendarPageWidth();
  const pagerHeight = useCalendarPagerHeight({ view, pageWidth });

  return (
    <VStack className="bg-background">
      <CalendarTitleBar viewTabsHint={viewTabsHint} />

      {view !== 'year' && <WeekdayRow />}

      <CalendarHeightTransition height={pagerHeight}>
        {/* 높이가 바뀌는 바깥이 아니라 내용에서 재어 애니메이션 동안 layout 이벤트가 이어지지 않는다 */}
        <Box onLayout={handlePagerLayout}>
          {match(view)
            .with('week', () => (
              <CalendarWeekPager pageWidth={pageWidth}>{children}</CalendarWeekPager>
            ))
            .with('month', () => (
              <CalendarMonthPager pageWidth={pageWidth}>{children}</CalendarMonthPager>
            ))
            .with('year', () => <CalendarYearPager pageWidth={pageWidth} />)
            .exhaustive()}
        </Box>
      </CalendarHeightTransition>
      {status != null && <Box className="px-4 pt-2">{status}</Box>}
    </VStack>
  );
}

function renderPlainPage(page: CalendarPageProps) {
  return <CalendarGrid {...page} />;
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
  pageWidth: number;
}

/** 기록을 기다리지 않고 날짜와 폭만으로 정해, 받기 전과 뒤의 높이가 같다. 월 보기는 그 달이 걸친 주만큼이다 */
function useCalendarPagerHeight({ view, pageWidth }: CalendarPagerHeightInput): number {
  const [selectedDateKey] = useFeedDateKey();
  const fontScaleRatio = useFontScaleRatio();

  return match(view)
    .with('year', () => getCalendarYearLayout({ pageWidth, fontScaleRatio }).height)
    .with(
      P.union('week', 'month'),
      (viewMode) =>
        CALENDAR_ROW_METRICS[viewMode].height *
        getCalendarPageWeekCount(viewMode, getCalendarPageKey(viewMode, selectedDateKey)),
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
