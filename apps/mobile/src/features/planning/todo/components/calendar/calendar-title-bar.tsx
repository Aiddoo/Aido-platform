import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addMonthsToDateKey,
  type DateKey,
  getMonthStartDateKey,
  isSameYearDateKey,
} from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import {
  formatWeekHeaderLabel,
  formatCalendarWeekLabel,
} from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Box,
  Flex,
  getTouchTargetInset,
  H4,
  HStack,
  IconButton,
  Text,
  VStack,
  TabLabel,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { range, uniq } from 'es-toolkit';
import { PressableFeedback, Tabs } from 'heroui-native';
import {
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type Ref,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { HostInstance, LayoutChangeEvent } from 'react-native';
import { match } from 'ts-pattern';

import {
  type CalendarView,
  calendarViewSchema,
} from '../../schemas/calendar-view-mode-storage.schema';
import { shiftCalendarDateKey } from '../../utils/calendar-grid.view-model';
import {
  type CalendarTitleBarLayout,
  getCalendarTitleBarLayout,
  YEAR_TITLE_MIN_SCALE,
} from '../../utils/calendar-title-bar.geometry';

const HEADER_GAP = 8;
// 29~31일에 시작하는 주가 5주차라 주 번호는 5를 넘지 않는다
const LAST_WEEK_OF_MONTH = 5;
const TODAY_CHIP_HEIGHT = 28;
const TODAY_CHIP_HIT_SLOP = getTouchTargetInset(TODAY_CHIP_HEIGHT);
const VIEW_TAB_HEIGHT = 28;
const VIEW_TAB_INSET = getTouchTargetInset(VIEW_TAB_HEIGHT);
const VIEW_TAB_HIT_SLOP = { top: VIEW_TAB_INSET, bottom: VIEW_TAB_INSET };
const ARROW_ICON_SIZE = 20;
const ARROW_BUTTON_SIZE = 32;
const ARROW_HIT_SLOP = getTouchTargetInset(ARROW_BUTTON_SIZE);

interface CalendarTitleBarProps {
  value: DateKey;
  onChange: (value: DateKey) => void;
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  /** 고를 수 있는 보기 */
  views: readonly CalendarView[];
  /** 보기 전환 탭에 붙는 처음 안내 */
  viewTabsHint?: ReactNode;
}

export function CalendarTitleBar({
  value,
  onChange,
  view,
  onViewChange,
  views,
  viewTabsHint,
}: CalendarTitleBarProps) {
  const { t } = useTranslation('common');
  const todayKey = useTodayKey();
  const {
    layout,
    rowRef,
    titleSampleRef,
    yearTitleSampleRef,
    todayChipSampleRef,
    viewModeTabsRef,
    navigationRef,
    handleRowLayout,
  } = useCalendarTitleBarLayout(view);
  const isInline = layout === 'inline';

  const handlePrevious = () => onChange(shiftCalendarDateKey({ view, dateKey: value, step: -1 }));
  const handleNext = () => onChange(shiftCalendarDateKey({ view, dateKey: value, step: 1 }));

  return (
    <Box className="pr-1.5 pb-2 pl-4">
      {/* 두 배치가 같은 자식을 써서 배치가 바뀌어도 보기 전환 탭이 다시 마운트되지 않는다 */}
      <Flex
        ref={rowRef}
        onLayout={handleRowLayout}
        direction={isInline ? 'row' : 'column'}
        align={isInline ? 'center' : 'stretch'}
        justify="between"
        gap={isInline ? HEADER_GAP : 0}
      >
        <HStack gap={HEADER_GAP} align="center" className="min-h-11 min-w-0 shrink">
          <CalendarTitleText view={view} value={value} />
          {value !== todayKey && (
            <PressableFeedback
              accessibilityRole="button"
              accessibilityLabel={t('calendar.goToToday')}
              onPress={() => onChange(todayKey)}
              hitSlop={TODAY_CHIP_HIT_SLOP}
            >
              <TodayChip />
            </PressableFeedback>
          )}
        </HStack>

        <HStack align="center" justify="between" className="min-h-11">
          <Box>
            <CalendarViewModeTabs
              ref={viewModeTabsRef}
              view={view}
              onViewChange={onViewChange}
              views={views}
            />
            {viewTabsHint}
          </Box>
          <CalendarNavigation
            ref={navigationRef}
            view={view}
            onPrevious={handlePrevious}
            onNext={handleNext}
          />
        </HStack>
      </Flex>
      <CalendarHeadingSample
        titleRef={titleSampleRef}
        yearTitleRef={yearTitleSampleRef}
        todayChipRef={todayChipSampleRef}
        view={view}
      />
    </Box>
  );
}

/** 보이는 제목이 아니라 이 언어·보기에서 가장 긴 제목으로 정해, 주·달을 넘겨도 한 줄·두 줄이 바뀌지 않는다 */
function useCalendarTitleBarLayout(view: CalendarView) {
  const { i18n } = useTranslation();
  const { fontScale } = useFontScale();
  const [layout, setLayout] = useState<CalendarTitleBarLayout>('inline');
  const rowRef = useRef<ComponentRef<typeof Box>>(null);
  const titleSampleRef = useRef<ComponentRef<typeof VStack>>(null);
  const yearTitleSampleRef = useRef<ComponentRef<typeof VStack>>(null);
  const todayChipSampleRef = useRef<ComponentRef<typeof Box>>(null);
  const viewModeTabsRef = useRef<ComponentRef<typeof Tabs>>(null);
  const navigationRef = useRef<ComponentRef<typeof Box>>(null);
  const decidedWidthRef = useRef<number | null>(null);

  const decideLayout = () => {
    const availableWidth = measureWidth(rowRef.current);
    const titleWidth = measureWidth(titleSampleRef.current);
    const yearTitleWidth = measureWidth(yearTitleSampleRef.current);
    const todayChipWidth = measureWidth(todayChipSampleRef.current);
    const viewModeTabsWidth = measureWidth(viewModeTabsRef.current);
    const navigationWidth = measureWidth(navigationRef.current);
    if (
      availableWidth == null ||
      titleWidth == null ||
      yearTitleWidth == null ||
      todayChipWidth == null ||
      viewModeTabsWidth == null ||
      navigationWidth == null
    ) {
      return;
    }
    decidedWidthRef.current = availableWidth;
    setLayout(
      getCalendarTitleBarLayout({
        availableWidth,
        gap: HEADER_GAP,
        titleWidth,
        yearTitleWidth,
        todayChipWidth,
        viewModeTabsWidth,
        navigationWidth,
      }),
    );
  };
  const handleLayoutInputChange = useEffectEvent(decideLayout);

  // onLayout은 그린 뒤에 와 한 프레임 다른 배치가 보이므로 그리기 전에 동기로 잰다(New Architecture)
  useLayoutEffect(() => {
    handleLayoutInputChange();
  }, [view, i18n.language, fontScale]);

  // 배치가 바뀌면 높이만 달라지므로 폭이 바뀔 때만 다시 정한다
  const handleRowLayout = (event: LayoutChangeEvent) => {
    if (event.nativeEvent.layout.width !== decidedWidthRef.current) {
      decideLayout();
    }
  };

  return {
    layout,
    rowRef,
    titleSampleRef,
    yearTitleSampleRef,
    todayChipSampleRef,
    viewModeTabsRef,
    navigationRef,
    handleRowLayout,
  };
}

/** New Architecture의 measure는 콜백을 바로 불러 그리기 전에 폭을 읽는다. 재지 못하면 null이다 */
function measureWidth(node: Pick<HostInstance, 'measure'> | null): number | null {
  let width: number | null = null;
  node?.measure((_x, _y, measuredWidth) => {
    width = measuredWidth;
  });
  return width;
}

interface CalendarHeadingSampleProps {
  titleRef: Ref<ComponentRef<typeof VStack>>;
  yearTitleRef: Ref<ComponentRef<typeof VStack>>;
  todayChipRef: Ref<ComponentRef<typeof Box>>;
  view: CalendarView;
}

/** 이 언어가 지금 보기에서 보일 수 있는 제목을 달마다 쌓아, 묶음 폭이 가장 넓은 제목의 폭이다 */
function CalendarHeadingSample({
  titleRef,
  yearTitleRef,
  todayChipRef,
  view,
}: CalendarHeadingSampleProps) {
  const todayDateKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const monthStartDateKey = getMonthStartDateKey(todayDateKey);
  const monthDateKeys = range(MONTHS_PER_YEAR).map((index) =>
    addMonthsToDateKey(monthStartDateKey, index),
  );

  const getTitles = ({ hasYear }: { hasYear: boolean }) =>
    monthDateKeys.map((monthDateKey) =>
      match(view)
        .with('week', () =>
          formatWeekHeaderLabel(
            { monthDateKey, weekOfMonth: LAST_WEEK_OF_MONTH, hasYear },
            dateFormatContext,
          ),
        )
        .with('month', () =>
          formatDateKeyLabel(monthDateKey, hasYear ? 'yearShortMonth' : 'month', dateFormatContext),
        )
        .with('year', () => formatDateKeyLabel(monthDateKey, 'year', dateFormatContext))
        .exhaustive(),
    );

  return (
    <VStack
      align="start"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute top-0 left-0 opacity-0"
    >
      <CalendarHeadingSample.Titles ref={titleRef} titles={getTitles({ hasYear: false })} />
      <CalendarHeadingSample.Titles ref={yearTitleRef} titles={getTitles({ hasYear: true })} />
      <Box ref={todayChipRef}>
        <TodayChip />
      </Box>
    </VStack>
  );
}

interface CalendarHeadingSampleTitlesProps {
  ref: Ref<ComponentRef<typeof VStack>>;
  titles: string[];
}

function CalendarHeadingSampleTitles({ ref, titles }: CalendarHeadingSampleTitlesProps) {
  return (
    <VStack ref={ref} collapsable={false}>
      {uniq(titles).map((title) => (
        // 헤더보다 길면 줄바꿈 대신 헤더 폭으로 잘려 잰 폭이 짧아지지 않는다
        <H4 key={title} numberOfLines={1}>
          {title}
        </H4>
      ))}
    </VStack>
  );
}
CalendarHeadingSample.Titles = CalendarHeadingSampleTitles;

function CalendarTitleText({ view, value }: Pick<CalendarTitleBarProps, 'view' | 'value'>) {
  const todayDateKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();

  const headerText = match(view)
    .with('week', () => formatCalendarWeekLabel(value, todayDateKey, dateFormatContext))
    .with('month', () =>
      formatDateKeyLabel(
        value,
        isSameYearDateKey(value, todayDateKey) ? 'month' : 'yearShortMonth',
        dateFormatContext,
      ),
    )
    .with('year', () => formatDateKeyLabel(value, 'year', dateFormatContext))
    .exhaustive();

  return (
    // 폭 360pt인 폰에서는 다른 해의 제목이 조금 넘친다. 연도와 달이 잘리지 않게 글자를 줄인다
    <H4
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={YEAR_TITLE_MIN_SCALE}
      className="shrink"
    >
      {headerText}
    </H4>
  );
}

function TodayChip() {
  const { t } = useTranslation('common');

  return (
    <Box
      style={{ minHeight: TODAY_CHIP_HEIGHT }}
      className="justify-center rounded-full bg-default px-2.5"
    >
      <Text size="e1" weight="semibold" color="muted">
        {t('relativeDay.today')}
      </Text>
    </Box>
  );
}

interface CalendarViewModeTabsProps extends Pick<
  CalendarTitleBarProps,
  'view' | 'onViewChange' | 'views'
> {
  ref: ComponentProps<typeof Tabs>['ref'];
}

function CalendarViewModeTabs({ ref, view, onViewChange, views }: CalendarViewModeTabsProps) {
  const { t } = useTranslation('todo');

  return (
    <Tabs
      ref={ref}
      value={view}
      onValueChange={(next) => onViewChange(calendarViewSchema.parse(next))}
    >
      <Tabs.List className="gap-0">
        <Tabs.Indicator />
        {views.includes('week') && (
          <CalendarViewModeTrigger value="week" accessibilityLabel={t('calendar.weekView')}>
            {t('calendar.week')}
          </CalendarViewModeTrigger>
        )}
        {views.includes('month') && (
          <CalendarViewModeTrigger value="month" accessibilityLabel={t('calendar.monthView')}>
            {t('calendar.month')}
          </CalendarViewModeTrigger>
        )}
        {views.includes('year') && (
          <CalendarViewModeTrigger value="year" accessibilityLabel={t('calendar.yearView')}>
            {t('calendar.year')}
          </CalendarViewModeTrigger>
        )}
      </Tabs.List>
    </Tabs>
  );
}

interface CalendarViewModeTriggerProps extends Pick<
  ComponentProps<typeof Tabs.Trigger>,
  'accessibilityLabel'
> {
  value: CalendarView;
  children: string;
}

function CalendarViewModeTrigger({ children, ...props }: CalendarViewModeTriggerProps) {
  return (
    <Tabs.Trigger
      hitSlop={VIEW_TAB_HIT_SLOP}
      className="min-h-0 p-0"
      testID={`calendar-view-${props.value}`}
      {...props}
    >
      {({ isSelected }) => (
        // 저장된 보기로 앱을 켜면 Tabs.Indicator가 그려지지 않을 때가 있어 선택 배경을 칸에도 둔다
        // 바탕이 나중에 붙어도 둥글게 처음부터 뷰로 둔다(Android)
        <Box
          collapsable={false}
          style={{ minHeight: VIEW_TAB_HEIGHT }}
          className={cn(
            'min-w-9 items-center justify-center rounded-full px-2',
            isSelected && 'bg-segment',
          )}
        >
          <TabLabel className="text-b4">{children}</TabLabel>
        </Box>
      )}
    </Tabs.Trigger>
  );
}

interface CalendarNavigationProps {
  ref: Ref<ComponentRef<typeof HStack>>;
  view: CalendarView;
  onPrevious: () => void;
  onNext: () => void;
}

function CalendarNavigation({ ref, view, onPrevious, onNext }: CalendarNavigationProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const labels = match(view)
    .with('week', () => ({
      previous: t('calendar.previousWeek'),
      next: t('calendar.nextWeek'),
    }))
    .with('month', () => ({
      previous: t('calendar.previousMonth'),
      next: t('calendar.nextMonth'),
    }))
    .with('year', () => ({
      previous: t('calendar.previousYear'),
      next: t('calendar.nextYear'),
    }))
    .exhaustive();

  return (
    <HStack ref={ref}>
      <IconButton
        accessibilityLabel={labels.previous}
        icon={
          <ArrowLeftIcon
            width={fontScaledSize(ARROW_ICON_SIZE)}
            height={fontScaledSize(ARROW_ICON_SIZE)}
            colorClassName="text-foreground"
          />
        }
        style={{ width: ARROW_BUTTON_SIZE, height: ARROW_BUTTON_SIZE }}
        className="min-h-0 min-w-0"
        hitSlop={ARROW_HIT_SLOP}
        onPress={onPrevious}
      />
      <IconButton
        accessibilityLabel={labels.next}
        icon={
          <ArrowRightIcon
            width={fontScaledSize(ARROW_ICON_SIZE)}
            height={fontScaledSize(ARROW_ICON_SIZE)}
            colorClassName="text-foreground"
          />
        }
        style={{ width: ARROW_BUTTON_SIZE, height: ARROW_BUTTON_SIZE }}
        className="min-h-0 min-w-0"
        hitSlop={ARROW_HIT_SLOP}
        onPress={onNext}
      />
    </HStack>
  );
}
