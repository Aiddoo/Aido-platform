import { useDeviceTraits } from '@src/bootstrap/providers/di-context';
import { Box } from '@src/shared/ui';
import { range } from 'es-toolkit';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import {
  addCalendarPages,
  getCalendarPageKey,
  getCalendarPageOffset,
} from '../../utils/calendar-grid.view-model';
import { clampCalendarPage, findCalendarPageAtOffset } from '../../utils/calendar-pager.geometry';
import type { CalendarGridPage } from './calendar-grid';

/** 가운데(오늘이 있는 쪽)에서 양쪽으로 둘 쪽 수. 주 보기에서는 약 5년, 월 보기에서는 약 21년이다 */
const CALENDAR_PAGE_RADIUS = 260;
export const CALENDAR_TOTAL_PAGES = CALENDAR_PAGE_RADIUS * 2 + 1;
export const CALENDAR_CENTER_PAGE = CALENDAR_PAGE_RADIUS;
/** 이 쪽 수 안에서 옮길 때만 넘기는 애니메이션을 쓴다. 더 멀면 중간 쪽을 훑지 않고 바로 간다 */
const MAX_ANIMATED_PAGE_JUMP = 1;
/** 보이는 쪽과 양옆 하나씩 세 쪽이다. 3을 주면 쪽에 딱 맞게 멈출 때 FlatList가 경계를 앞 쪽에도 넣어 네 쪽을 붙인다 */
const PAGER_WINDOW_SIZE = 2.5;
const PAGES = range(CALENDAR_TOTAL_PAGES);

interface CalendarPageListProps {
  value: number;
  /** 달력이 잰 쪽 너비. 주·월을 바꿀 때마다 새로 재지 않도록 바깥에서 받는다 */
  pageWidth: number;
  onChange: (page: number) => void;
  /** `isShown`은 지금 보이거나 곧 보일 쪽인지다. 메모리가 적은 기기의 옆 쪽은 넘기기 시작할 때 켜진다 */
  children: (page: number, isShown: boolean) => ReactNode;
}

interface CalendarPagerProps extends Pick<
  CalendarGridPage,
  'value' | 'onChange' | 'viewMode' | 'pageWidth'
> {
  children: (page: CalendarGridPage) => ReactNode;
}

export function CalendarPager({
  viewMode,
  value,
  pageWidth,
  onChange,
  children,
}: CalendarPagerProps) {
  // 보기마다 처음 연 주·달이 가운데 쪽이다. 선택한 날이 바뀌어도 기준은 그대로다.
  const [centerPageKey] = useState(() => getCalendarPageKey(viewMode, value));
  const selectedPage = CALENDAR_CENTER_PAGE + getCalendarPageOffset(viewMode, centerPageKey, value);

  // 분할 화면에서 폭이 줄면 예전 오프셋으로 마지막 쪽이 선택될 수 있어 목록만 새로 단다.
  return (
    <CalendarPageList
      key={pageWidth}
      value={clampCalendarPage(selectedPage, CALENDAR_TOTAL_PAGES)}
      pageWidth={pageWidth}
      onChange={(page) => onChange(addCalendarPages(viewMode, value, page - selectedPage))}
    >
      {(page, isShown) =>
        children({
          viewMode,
          pageKey: addCalendarPages(viewMode, centerPageKey, page - CALENDAR_CENTER_PAGE),
          pageWidth,
          value,
          isShown,
          onChange,
        })
      }
    </CalendarPageList>
  );
}

function CalendarPageList({ value, pageWidth, onChange, children }: CalendarPageListProps) {
  const { isLowMemoryDevice } = useDeviceTraits();
  const flatListRef = useRef<FlatList<number>>(null);
  // 새 목록은 옛 목록이 머문 쪽이 아니라 고른 쪽에서 시작한다. 폭이 바뀌는 동안 옛 목록은 고른 날짜와 어긋날 수 있다
  const [initialPage] = useState(value);
  const currentPageRef = useRef(initialPage);
  // initialScrollIndex만 두면 다시 열 때 네이티브 contentSize가 0이라 scrollTo가 잘려 날짜 줄이 빈다. contentOffset으로 준다
  const [initialContentOffset] = useState(() => ({ x: initialPage * pageWidth, y: 0 }));
  // 메모리가 적은 기기에서만 바뀐다. 다른 기기는 넘기기 시작할 때 쪽을 다시 그리지 않는다
  const [isPaging, setIsPaging] = useState(false);

  useEffect(() => {
    if (value === currentPageRef.current) {
      return;
    }
    const distance = Math.abs(value - currentPageRef.current);
    currentPageRef.current = value;
    flatListRef.current?.scrollToIndex({
      index: value,
      animated: distance <= MAX_ANIMATED_PAGE_JUMP,
    });
  }, [value]);

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIsPaging(false);
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const page = findCalendarPageAtOffset({
      offsetX: contentOffset.x,
      viewportWidth: layoutMeasurement.width,
      pageWidth,
      totalPages: CALENDAR_TOTAL_PAGES,
    });
    // 네이티브는 넘기지 않아도(뷰가 창에서 떨어질 때 등) 스크롤 끝을 보낸다. 옛 폭의 목록이 보낸 것은 넘긴 쪽이 아니다
    if (page == null || page === currentPageRef.current) {
      return;
    }
    currentPageRef.current = page;
    onChange(page);
  };

  const getItemLayout = (_: unknown, index: number) => ({
    length: pageWidth,
    offset: pageWidth * index,
    index,
  });

  const renderItem = ({ item: page }: { item: number }) => (
    <Box style={{ width: pageWidth }}>
      {children(page, !isLowMemoryDevice || isPaging || page === value)}
    </Box>
  );

  return (
    <FlatList
      ref={flatListRef}
      horizontal
      pagingEnabled
      data={PAGES}
      keyExtractor={(page) => String(page)}
      renderItem={renderItem}
      getItemLayout={getItemLayout}
      initialScrollIndex={initialPage}
      contentOffset={initialContentOffset}
      showsHorizontalScrollIndicator={false}
      onScrollBeginDrag={isLowMemoryDevice ? () => setIsPaging(true) : undefined}
      onMomentumScrollEnd={handleScrollEnd}
      onScrollToIndexFailed={(info) => {
        flatListRef.current?.scrollToOffset({
          offset: info.averageItemLength * info.index,
          animated: false,
        });
      }}
      // 보이는 쪽과 양옆 하나씩만 붙여 둔다. 쪽마다 Canvas가 하나라 붙은 수가 그래픽 메모리다. 옆 쪽은 넘길 때 비지 않게 미리 그린다
      windowSize={PAGER_WINDOW_SIZE}
      // 보기를 바꾼 첫 프레임에는 보이는 쪽만 그리고, 양옆 쪽은 다음 배치에서 채운다
      initialNumToRender={1}
      maxToRenderPerBatch={2}
      testID="calendar-pager"
    />
  );
}
