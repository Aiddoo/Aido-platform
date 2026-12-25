import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addMonthsToDateKey,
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

import { useCalendarView } from '../../hooks/use-calendar-view';
import { useFeedDateKey, useFeedFriendId } from '../../hooks/use-feed-params';
import { type CalendarView, calendarViewSchema } from '../../schemas/feed-params.schema';
import { shiftCalendarDateKey } from '../../utils/calendar-grid.view-model';
import {
  type CalendarTitleBarLayout,
  getCalendarTitleBarLayout,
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
  /** 보기 전환 탭에 붙는 처음 안내 */
  viewTabsHint?: ReactNode;
}

export function CalendarTitleBar({ viewTabsHint }: CalendarTitleBarProps) {
  const { t } = useTranslation('common');
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const todayKey = useTodayKey();
  const [view] = useCalendarView();
  const { layout, rowRef, headingSampleRef, viewModeTabsRef, navigationRef, handleRowLayout } =
    useCalendarTitleBarLayout();
  const isInline = layout === 'inline';

  const handlePrevious = () =>
    setSelectedDateKey(shiftCalendarDateKey({ view, dateKey: selectedDateKey, step: -1 }));
  const handleNext = () =>
    setSelectedDateKey(shiftCalendarDateKey({ view, dateKey: selectedDateKey, step: 1 }));

  return (
    <Box className="pr-1.5 pb-0.5 pl-4">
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
          <CalendarTitleText />
          {selectedDateKey !== todayKey && (
            <PressableFeedback
              accessibilityRole="button"
              accessibilityLabel={t('calendar.goToToday')}
              onPress={() => setSelectedDateKey(todayKey)}
              hitSlop={TODAY_CHIP_HIT_SLOP}
            >
              <TodayChip />
            </PressableFeedback>
          )}
        </HStack>

        <HStack align="center" justify="between" className="min-h-11">
          <Box>
            <CalendarViewModeTabs ref={viewModeTabsRef} />
            {viewTabsHint}
          </Box>
          <CalendarNavigation ref={navigationRef} onPrevious={handlePrevious} onNext={handleNext} />
        </HStack>
      </Flex>
      <CalendarHeadingSample ref={headingSampleRef} />
    </Box>
  );
}

/** 보이는 제목이 아니라 이 언어·보기에서 가장 긴 제목으로 정해, 주·달을 넘겨도 한 줄·두 줄이 바뀌지 않는다 */
function useCalendarTitleBarLayout() {
  const [view] = useCalendarView();
  const { i18n } = useTranslation();
  const { fontScale } = useFontScale();
  const [layout, setLayout] = useState<CalendarTitleBarLayout>('inline');
  const rowRef = useRef<ComponentRef<typeof Box>>(null);
  const headingSampleRef = useRef<ComponentRef<typeof HStack>>(null);
  const viewModeTabsRef = useRef<ComponentRef<typeof Tabs>>(null);
  const navigationRef = useRef<ComponentRef<typeof Box>>(null);
  const decidedWidthRef = useRef<number | null>(null);

  const decideLayout = () => {
    const availableWidth = measureWidth(rowRef.current);
    const widestHeadingWidth = measureWidth(headingSampleRef.current);
    const viewModeTabsWidth = measureWidth(viewModeTabsRef.current);
    const navigationWidth = measureWidth(navigationRef.current);
    if (
      availableWidth == null ||
      widestHeadingWidth == null ||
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
        widestHeadingWidth,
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
    headingSampleRef,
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

/** 이 언어가 지금 보기에서 보일 수 있는 제목을 달마다 쌓고 '오늘'을 붙여, 묶음 폭이 가장 넓은 머리의 폭이다 */
function CalendarHeadingSample({ ref }: { ref: Ref<ComponentRef<typeof HStack>> }) {
  const [view] = useCalendarView();
  const todayDateKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const monthStartDateKey = getMonthStartDateKey(todayDateKey);

  // 다른 해의 제목에 붙는 연도는 뺀다. 넣으면 폭 360pt인 폰의 월 보기가 두 줄 배치가 된다
  const titles = range(MONTHS_PER_YEAR).map((index) => {
    const monthDateKey = addMonthsToDateKey(monthStartDateKey, index);
    return match(view)
      .with('week', () =>
        formatWeekHeaderLabel(
          { monthDateKey, weekOfMonth: LAST_WEEK_OF_MONTH, hasYear: false },
          dateFormatContext,
        ),
      )
      .with('month', () => formatDateKeyLabel(monthDateKey, 'month', dateFormatContext))
      .with('year', () => formatDateKeyLabel(monthDateKey, 'year', dateFormatContext))
      .exhaustive();
  });

  return (
    <HStack
      ref={ref}
      gap={HEADER_GAP}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute top-0 left-0 opacity-0"
    >
      <VStack>
        {uniq(titles).map((title) => (
          // 헤더보다 길면 줄바꿈 대신 헤더 폭으로 잘려 잰 폭이 짧아지지 않는다
          <H4 key={title} numberOfLines={1}>
            {title}
          </H4>
        ))}
      </VStack>
      <TodayChip />
    </HStack>
  );
}

function CalendarTitleText() {
  const [view] = useCalendarView();
  const [selectedDateKey] = useFeedDateKey();
  const todayDateKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();

  const headerText = match(view)
    .with('week', () => formatCalendarWeekLabel(selectedDateKey, todayDateKey, dateFormatContext))
    .with('month', () =>
      formatDateKeyLabel(
        selectedDateKey,
        isSameYearDateKey(selectedDateKey, todayDateKey) ? 'month' : 'yearShortMonth',
        dateFormatContext,
      ),
    )
    .with('year', () => formatDateKeyLabel(selectedDateKey, 'year', dateFormatContext))
    .exhaustive();

  return (
    // 폭 360pt인 폰에서는 다른 해의 제목이 조금 넘친다. 연도와 달이 잘리지 않게 글자를 줄인다
    <H4 numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className="shrink">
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

function CalendarViewModeTabs({ ref }: Pick<ComponentProps<typeof Tabs>, 'ref'>) {
  const { t } = useTranslation('todo');
  const [friendId] = useFeedFriendId();
  const [view, { setView }] = useCalendarView();

  return (
    <Tabs ref={ref} value={view} onValueChange={(next) => setView(calendarViewSchema.parse(next))}>
      <Tabs.List className="gap-0">
        <Tabs.Indicator />
        <CalendarViewModeTrigger value="week" accessibilityLabel={t('calendar.weekView')}>
          {t('calendar.week')}
        </CalendarViewModeTrigger>
        <CalendarViewModeTrigger value="month" accessibilityLabel={t('calendar.monthView')}>
          {t('calendar.month')}
        </CalendarViewModeTrigger>
        {friendId == null && (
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
        <Box
          style={{ minHeight: VIEW_TAB_HEIGHT }}
          className={cn(
            'min-w-9 items-center justify-center rounded-full px-2',
            isSelected && 'bg-segment',
          )}
        >
          <Tabs.Label className="text-b4">{children}</Tabs.Label>
        </Box>
      )}
    </Tabs.Trigger>
  );
}

interface CalendarNavigationProps {
  ref: Ref<ComponentRef<typeof HStack>>;
  onPrevious: () => void;
  onNext: () => void;
}

function CalendarNavigation({ ref, onPrevious, onNext }: CalendarNavigationProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const [view] = useCalendarView();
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
