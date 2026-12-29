import type { DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { HStack, VStack } from '@src/shared/ui';
import { compact, mapValues } from 'es-toolkit';
import { useMemo } from 'react';

import type { CompletionsByDate } from '../../domains/daily-completions.model';
import type { CalendarViewMode } from '../../schemas/calendar-view-mode-storage.schema';
import { getMonthViewDayState } from '../../utils/calendar-day.view-model';
import {
  CALENDAR_GRID_PADDING_X,
  getCalendarCellWidth,
  getMarkScale,
  placeMarks,
} from '../../utils/calendar-grid.geometry';
import { getCalendarPageWeeks } from '../../utils/calendar-grid.view-model';
import { CalendarCompletionMarks } from './calendar-completion-marks';
import { CalendarDateCell } from './calendar-date-cell';

const NO_COMPLETIONS: CompletionsByDate = {};

/** 주나 달 한 쪽이 받는 값 */
export interface CalendarGridPage {
  viewMode: CalendarViewMode;
  /** 주 보기는 그 주의 일요일, 월 보기는 그 달 1일 */
  pageKey: DateKey;
  pageWidth: number;
  value: DateKey;
  /** 지금 보이거나 곧 보일 쪽인지. 아니면 날짜만 그리고 표시의 Canvas는 올리지 않는다 */
  isShown: boolean;
  onChange: (value: DateKey) => void;
}

interface CalendarGridProps extends CalendarGridPage {
  /** 아직 받지 못했으면 없다. 날짜는 먼저 보이고 표시는 받은 뒤 같은 자리에 나타난다 */
  completions?: CompletionsByDate | undefined;
  /** 손을 떼기 전, 누른 순간의 날짜. 그날 할 일을 미리 받는 데 쓴다. 칸이 memo라 바뀌지 않는 함수여야 한다 */
  onPrefetch?: (dateKey: DateKey) => void;
}

/** 주나 달 한 쪽. 날짜와 누르는 자리는 칸이, 완료 표시는 쪽에 하나인 Canvas가 그린다 */
export function CalendarGrid({
  viewMode,
  pageKey,
  pageWidth,
  value,
  isShown,
  onChange,
  completions,
  onPrefetch,
}: CalendarGridProps) {
  const { t } = useTranslation(['todo', 'common']);
  const { locale, timezone } = useDateFormatContext();
  const todayKey = useTodayKey();
  const cellWidth = getCalendarCellWidth(pageWidth);
  // 쪽·언어가 같으면 칸 글자와 요일을 다시 만들지 않는다. 날짜를 골라도 Intl을 부르지 않는다
  const weeks = useMemo(
    () => getCalendarPageWeeks(viewMode, pageKey, { locale, timezone }),
    [viewMode, pageKey, locale, timezone],
  );
  // 이 배열이 바뀌면 네이티브 그림을 새로 만든다. 날짜만 옮길 때 같은 배열임을 고정한다
  const placedMarks = useMemo(
    () => completions && placeMarks({ weeks, completions, viewMode, cellWidth }),
    [weeks, completions, viewMode, cellWidth],
  );
  const progressTexts = mapValues(completions ?? NO_COMPLETIONS, ({ totalTodos, completedTodos }) =>
    t('todo:calendar.progress', { total: totalTodos, completed: completedTodos }),
  );
  const todayText = t('common:relativeDay.today');

  return (
    <VStack>
      <CalendarCompletionMarks
        placedMarks={isShown ? placedMarks : undefined}
        scale={getMarkScale(viewMode, cellWidth)}
        selectedDateKey={value}
      />
      {weeks.map((week, weekIndex) => (
        // 주 순서는 고정되어 index가 안정적인 key다.
        <HStack key={weekIndex} style={{ paddingHorizontal: CALENDAR_GRID_PADDING_X }}>
          {week.map((day) => {
            const { dateKey, dayOfWeek } = day;
            const progressText = progressTexts[dateKey];
            return (
              <CalendarDateCell
                key={dateKey}
                viewMode={viewMode}
                day={day}
                {...getMonthViewDayState({
                  dateKey,
                  dayOfWeek,
                  selectedDateKey: value,
                  todayKey,
                })}
                valueText={
                  dateKey === todayKey
                    ? compact([progressText, todayText]).join(', ')
                    : progressText
                }
                onSelect={onChange}
                onPrefetch={onPrefetch}
              />
            );
          })}
        </HStack>
      ))}
    </VStack>
  );
}
